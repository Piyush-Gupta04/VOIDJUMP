import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { PROMPT_BANK } from '../src/data/prompts.ts';
import { appendRecentPromptHistory, selectUnlimitedPrompts } from '../src/engine/daily.ts';
import {
  evaluateAnswer,
  findSpellingSuggestion,
  pickShowcaseAnswers,
  ROUND_DURATION_SECONDS,
} from '../src/engine/matcher.ts';
import type {
  DifficultyLevel,
  PublicRoomListing,
  RoomChatMessage,
  RoomMatchRoundReport,
  RoomPhase,
  RoomPlayerRoundOutcome,
  RoomSnapshot,
  RoomVisibility,
  TriviaPrompt,
} from '../src/types/game.ts';

const PORT = Number(process.env.PORT || 3001);
const MAX_ROOM_PLAYERS = 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface InternalPlayer {
  id: string;
  name: string;
  socket: WebSocket;
  totalPoints: number;
  totalLightYears: number;
  hasSubmitted: boolean;
  pendingAnswer: string;
  submittedAtMs: number | null;
}

interface InternalRoom {
  code: string;
  name: string;
  visibility: RoomVisibility;
  difficulty: DifficultyLevel;
  phase: RoomPhase;
  hostId: string;
  players: InternalPlayer[];
  prompts: TriviaPrompt[];
  roundIndex: number;
  roundStartedAt: number | null;
  roundEndsAt: number | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  revealOutcomes: RoomPlayerRoundOutcome[];
  roundHistory: RoomMatchRoundReport[];
  rematchRequesters: string[];
  recentPromptOrder: string[];
  chatMessages: RoomChatMessage[];
}

const rooms = new Map<string, InternalRoom>();
const socketToRoom = new Map<WebSocket, { roomCode: string; playerId: string }>();

function generateCode(): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function generatePlayerId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 20);
  return cleaned || fallback;
}

function isValidDifficulty(val: unknown): val is DifficultyLevel {
  return val === 'easy' || val === 'medium' || val === 'hard' || val === 'abyss';
}

function isValidVisibility(val: unknown): val is RoomVisibility {
  return val === 'public' || val === 'private';
}

function buildPublicListings(): PublicRoomListing[] {
  const list: PublicRoomListing[] = [];
  for (const room of rooms.values()) {
    if (room.visibility !== 'public') continue;
    if (room.phase !== 'waiting' && room.phase !== 'finished') continue;
    const host = room.players.find((p) => p.id === room.hostId);
    list.push({
      code: room.code,
      name: room.name,
      hostName: host?.name ?? 'Host',
      difficulty: room.difficulty,
      playerCount: room.players.length,
      maxPlayers: MAX_ROOM_PLAYERS,
      phase: room.phase,
    });
  }
  return list;
}

function buildSnapshot(room: InternalRoom): RoomSnapshot {
  const prompt =
    room.phase === 'playing' || room.phase === 'reveal'
      ? room.prompts[room.roundIndex] ?? null
      : null;

  return {
    code: room.code,
    name: room.name,
    visibility: room.visibility,
    difficulty: room.difficulty,
    maxPlayers: MAX_ROOM_PLAYERS,
    phase: room.phase,
    hostId: room.hostId,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      totalPoints: p.totalPoints,
      totalLightYears: p.totalLightYears,
      hasSubmitted: p.hasSubmitted,
      connected: p.socket.readyState === WebSocket.OPEN,
    })),
    roundIndex: room.roundIndex,
    totalRounds: room.prompts.length || 7,
    roundEndsAt: room.roundEndsAt,
    currentPrompt: prompt
      ? {
          id: prompt.id,
          category: prompt.category,
          difficulty: prompt.difficulty,
          question: prompt.question,
          hint: prompt.hint,
        }
      : null,
    revealOutcomes: room.phase === 'reveal' ? room.revealOutcomes : [],
    showcaseAnswers:
      room.phase === 'reveal' && prompt ? pickShowcaseAnswers(prompt) : [],
    matchReport: room.phase === 'finished' ? room.roundHistory : [],
    rematchRequesters: room.phase === 'finished' ? room.rematchRequesters : [],
    chatMessages: room.chatMessages,
  };
}

function sendJson(socket: WebSocket, payload: unknown): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: InternalRoom): void {
  const snapshot = buildSnapshot(room);
  for (const player of room.players) {
    sendJson(player.socket, { type: 'room_state', room: snapshot, yourPlayerId: player.id });
  }
}

function broadcastPublicRooms(wss: WebSocketServer): void {
  const listings = buildPublicListings();
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN && !socketToRoom.has(client)) {
      sendJson(client, { type: 'public_rooms', rooms: listings });
    }
  }
}

function clearRoomTimer(room: InternalRoom): void {
  if (room.roundTimer) {
    clearTimeout(room.roundTimer);
    room.roundTimer = null;
  }
}

function revealCurrentRound(room: InternalRoom): void {
  if (room.phase !== 'playing') return;
  clearRoomTimer(room);

  const prompt = room.prompts[room.roundIndex];
  if (!prompt) return;

  const roundStart = room.roundStartedAt ?? Date.now();
  const showcase = pickShowcaseAnswers(prompt);

  const outcomes: RoomPlayerRoundOutcome[] = room.players.map((player) => {
    const raw = player.pendingAnswer;
    const evalResult = raw.trim()
      ? evaluateAnswer(prompt, raw)
      : { matched: null, tier: 'misfire' as const, points: 0, lightYears: 0, fuzzyMatched: false };

    const timedOut = player.submittedAtMs === null;
    const rawElapsed = timedOut
      ? ROUND_DURATION_SECONDS
      : (player.submittedAtMs! - roundStart) / 1000;
    const timeUsedSeconds = Number(
      Math.min(ROUND_DURATION_SECONDS, Math.max(0.1, rawElapsed)).toFixed(1),
    );

    player.totalPoints += evalResult.points;
    player.totalLightYears += evalResult.lightYears;

    return {
      playerId: player.id,
      playerName: player.name,
      userInput: raw.trim(),
      matchedCanonical: evalResult.matched?.canonical ?? null,
      tier: evalResult.tier,
      points: evalResult.points,
      lightYears: evalResult.lightYears,
      timeUsedSeconds,
      timedOut,
      fuzzyMatched: evalResult.fuzzyMatched,
      fact: evalResult.matched?.fact,
    };
  });

  outcomes.sort((a, b) => b.points - a.points || a.timeUsedSeconds - b.timeUsedSeconds);
  room.revealOutcomes = outcomes;
  room.roundHistory.push({
    roundNumber: room.roundIndex + 1,
    promptId: prompt.id,
    category: prompt.category,
    question: prompt.question,
    showcaseAnswers: showcase,
    outcomes,
  });
  room.roundEndsAt = null;
  room.phase = 'reveal';
  broadcastRoom(room);
}

function startRound(room: InternalRoom, roundIndex: number): void {
  clearRoomTimer(room);
  const now = Date.now();
  room.roundIndex = roundIndex;
  room.phase = 'playing';
  room.revealOutcomes = [];
  room.roundStartedAt = now;
  room.roundEndsAt = now + ROUND_DURATION_SECONDS * 1000;

  for (const player of room.players) {
    player.hasSubmitted = false;
    player.pendingAnswer = '';
    player.submittedAtMs = null;
  }

  room.roundTimer = setTimeout(() => {
    revealCurrentRound(room);
  }, ROUND_DURATION_SECONDS * 1000 + 200);

  broadcastRoom(room);
}

function startMissionInRoom(room: InternalRoom, wss: WebSocketServer): void {
  const prompts = selectUnlimitedPrompts(PROMPT_BANK, room.difficulty, room.recentPromptOrder);
  room.recentPromptOrder = appendRecentPromptHistory(
    room.recentPromptOrder,
    prompts.map((p) => p.id),
  );

  room.prompts = prompts;
  room.roundHistory = [];
  room.rematchRequesters = [];
  for (const player of room.players) {
    player.totalPoints = 0;
    player.totalLightYears = 0;
  }

  startRound(room, 0);
  broadcastPublicRooms(wss);
}

function removePlayerFromCurrentRoom(socket: WebSocket, wss: WebSocketServer): void {
  const membership = socketToRoom.get(socket);
  if (!membership) return;
  socketToRoom.delete(socket);

  const room = rooms.get(membership.roomCode);
  if (!room) return;

  room.players = room.players.filter((p) => p.id !== membership.playerId);
  room.rematchRequesters = room.rematchRequesters.filter((id) => id !== membership.playerId);
  if (room.players.length === 0) {
    clearRoomTimer(room);
    rooms.delete(room.code);
    broadcastPublicRooms(wss);
    return;
  }

  if (room.hostId === membership.playerId) {
    room.hostId = room.players[0].id;
  }

  if (room.phase === 'playing' && room.players.every((p) => p.hasSubmitted)) {
    revealCurrentRound(room);
  } else {
    broadcastRoom(room);
  }
  broadcastPublicRooms(wss);
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json',
};

const distDir = resolve(process.cwd(), 'dist');

const httpServer = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const rawUrlPath = (req.url || '/').split('?')[0];
  let urlPath = rawUrlPath;
  try {
    urlPath = decodeURIComponent(rawUrlPath);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Bad request' }));
    return;
  }

  if (urlPath === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }

  if (urlPath === '/api/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ rooms: buildPublicListings() }));
    return;
  }

  if (urlPath === '/api/room-info' && req.method === 'GET') {
    const queryStr = (req.url || '').split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const code = (params.get('code') || '').trim().toUpperCase();
    const room = code ? rooms.get(code) : undefined;
    if (!room) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ found: false }));
      return;
    }
    const host = room.players.find((p) => p.id === room.hostId);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        found: true,
        room: {
          code: room.code,
          name: room.name,
          hostName: host?.name ?? 'Host',
          visibility: room.visibility,
          difficulty: room.difficulty,
          playerCount: room.players.length,
          maxPlayers: MAX_ROOM_PLAYERS,
          phase: room.phase,
        },
      }),
    );
    return;
  }

  if (urlPath.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  if (existsSync(distDir)) {
    const requested = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    let filePath = resolve(distDir, requested);
    if (filePath !== distDir && !filePath.startsWith(distDir + sep)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }
    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      filePath = join(distDir, 'index.html');
    }
    if (existsSync(filePath)) {
      const ext = extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(readFileSync(filePath));
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

// Keep Render WebSocket connections alive while idle in lobbies
const wsHeartbeatTimer = setInterval(() => {
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.ping();
    }
  }
}, 25000);
wss.on('close', () => {
  clearInterval(wsHeartbeatTimer);
});

wss.on('connection', (socket) => {
  sendJson(socket, { type: 'public_rooms', rooms: buildPublicListings() });

  socket.on('message', (rawData) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(rawData)) as Record<string, unknown>;
    } catch {
      sendJson(socket, { type: 'error', message: 'Invalid message format.' });
      return;
    }

    switch (msg.type) {
      case 'list_rooms': {
        sendJson(socket, { type: 'public_rooms', rooms: buildPublicListings() });
        break;
      }

      case 'create_room': {
        removePlayerFromCurrentRoom(socket, wss);
        const playerName = sanitizeName(msg.playerName, 'Explorer 1');
        const visibility: RoomVisibility = isValidVisibility(msg.visibility)
          ? msg.visibility
          : 'public';
        const difficulty: DifficultyLevel = isValidDifficulty(msg.difficulty)
          ? msg.difficulty
          : 'medium';
        const roomName = sanitizeName(msg.roomName, `${playerName}'s Room`);

        const code = generateCode();
        const playerId = generatePlayerId();

        const room: InternalRoom = {
          code,
          name: roomName,
          visibility,
          difficulty,
          phase: 'waiting',
          hostId: playerId,
          players: [
            {
              id: playerId,
              name: playerName,
              socket,
              totalPoints: 0,
              totalLightYears: 0,
              hasSubmitted: false,
              pendingAnswer: '',
              submittedAtMs: null,
            },
          ],
          prompts: [],
          roundIndex: 0,
          roundStartedAt: null,
          roundEndsAt: null,
          roundTimer: null,
          revealOutcomes: [],
          roundHistory: [],
          rematchRequesters: [],
          recentPromptOrder: [],
          chatMessages: [],
        };

        rooms.set(code, room);
        socketToRoom.set(socket, { roomCode: code, playerId });
        broadcastRoom(room);
        broadcastPublicRooms(wss);
        break;
      }

      case 'join_room': {
        const rawCode = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        const room = rooms.get(rawCode);
        if (!room) {
          sendJson(socket, { type: 'error', message: `Room "${rawCode}" was not found.` });
          return;
        }
        if (room.players.length >= MAX_ROOM_PLAYERS) {
          sendJson(socket, {
            type: 'error',
            message: `Room ${room.code} is full (${MAX_ROOM_PLAYERS}/${MAX_ROOM_PLAYERS} players).`,
          });
          return;
        }
        if (room.phase !== 'waiting' && room.phase !== 'finished') {
          sendJson(socket, {
            type: 'error',
            message: 'This mission is already in progress. Wait for the next round!',
          });
          return;
        }

        removePlayerFromCurrentRoom(socket, wss);
        const playerId = generatePlayerId();
        const playerName = sanitizeName(msg.playerName, `Explorer ${room.players.length + 1}`);

        room.players.push({
          id: playerId,
          name: playerName,
          socket,
          totalPoints: 0,
          totalLightYears: 0,
          hasSubmitted: false,
          pendingAnswer: '',
          submittedAtMs: null,
        });
        socketToRoom.set(socket, { roomCode: room.code, playerId });
        broadcastRoom(room);
        broadcastPublicRooms(wss);
        break;
      }

      case 'leave_room': {
        removePlayerFromCurrentRoom(socket, wss);
        sendJson(socket, { type: 'left_room' });
        break;
      }

      case 'set_difficulty': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || room.hostId !== membership.playerId) return;
        if (room.phase !== 'waiting' && room.phase !== 'finished') return;
        if (isValidDifficulty(msg.difficulty)) {
          room.difficulty = msg.difficulty;
          broadcastRoom(room);
          broadcastPublicRooms(wss);
        }
        break;
      }

      case 'start_mission': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || room.hostId !== membership.playerId) return;
        if (room.phase !== 'waiting' && room.phase !== 'finished') return;
        startMissionInRoom(room, wss);
        break;
      }

      case 'submit_answer': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || room.phase !== 'playing') return;

        const player = room.players.find((p) => p.id === membership.playerId);
        if (!player || player.hasSubmitted) return;

        const prompt = room.prompts[room.roundIndex];
        const raw = typeof msg.answer === 'string' ? msg.answer.slice(0, 100) : '';
        const trimmed = raw.trim();
        const isPass = msg.pass === true || !trimmed;

        if (!isPass && prompt) {
          const check = evaluateAnswer(prompt, trimmed);
          if (!check.matched) {
            const suggestion = findSpellingSuggestion(prompt, trimmed);
            sendJson(socket, {
              type: 'answer_rejected',
              rejected: trimmed,
              suggestion: suggestion?.suggestion ?? null,
              message: `“${trimmed}” wasn’t recognized — keep trying!`,
            });
            return;
          }
        }

        player.pendingAnswer = isPass ? '' : trimmed;
        player.hasSubmitted = true;
        player.submittedAtMs = Date.now();

        if (room.players.every((p) => p.hasSubmitted)) {
          revealCurrentRound(room);
        } else {
          broadcastRoom(room);
        }
        break;
      }

      case 'next_round': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || room.hostId !== membership.playerId || room.phase !== 'reveal') return;

        if (room.roundIndex + 1 >= room.prompts.length) {
          room.phase = 'finished';
          room.roundEndsAt = null;
          room.rematchRequesters = [];
          broadcastRoom(room);
          broadcastPublicRooms(wss);
        } else {
          startRound(room, room.roundIndex + 1);
        }
        break;
      }

      case 'request_rematch': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || room.phase !== 'finished') return;

        const already = room.rematchRequesters.includes(membership.playerId);
        room.rematchRequesters = already
          ? room.rematchRequesters.filter((id) => id !== membership.playerId)
          : [...room.rematchRequesters, membership.playerId];
        broadcastRoom(room);
        break;
      }

      case 'send_chat': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || (room.phase !== 'waiting' && room.phase !== 'finished')) return;

        const player = room.players.find((p) => p.id === membership.playerId);
        if (!player) return;

        const rawText = typeof msg.text === 'string' ? msg.text : '';
        const cleanedText = rawText.replace(/\s+/g, ' ').trim().slice(0, 240);
        if (!cleanedText) return;

        const replyToId = typeof msg.replyToId === 'string' ? msg.replyToId.trim() : '';
        const replyTarget = replyToId ? room.chatMessages.find((m) => m.id === replyToId) : undefined;

        const chatMsg: RoomChatMessage = {
          id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          playerId: player.id,
          playerName: player.name,
          isHost: player.id === room.hostId,
          text: cleanedText,
          timestamp: new Date().toISOString(),
          phase: room.phase,
          replyTo: replyTarget
            ? {
                id: replyTarget.id,
                playerName: replyTarget.playerName,
                text: replyTarget.text.slice(0, 90),
              }
            : null,
          reactions: {},
        };

        room.chatMessages = [...room.chatMessages, chatMsg].slice(-100);
        broadcastRoom(room);
        break;
      }

      case 'react_chat': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || (room.phase !== 'waiting' && room.phase !== 'finished')) return;

        const player = room.players.find((p) => p.id === membership.playerId);
        if (!player) return;

        const messageId = typeof msg.messageId === 'string' ? msg.messageId.trim() : '';
        const emoji = typeof msg.emoji === 'string' ? msg.emoji.trim().slice(0, 16) : '';
        if (!messageId || !emoji) return;

        const targetMsg = room.chatMessages.find((m) => m.id === messageId);
        if (!targetMsg) return;

        const nextReactions = { ...(targetMsg.reactions || {}) };
        const existingList = Array.isArray(nextReactions[emoji]) ? [...nextReactions[emoji]] : [];
        const hasReacted = existingList.some((u) => u.playerId === player.id);

        if (hasReacted) {
          const filtered = existingList.filter((u) => u.playerId !== player.id);
          if (filtered.length === 0) {
            delete nextReactions[emoji];
          } else {
            nextReactions[emoji] = filtered;
          }
        } else {
          nextReactions[emoji] = [...existingList, { playerId: player.id, playerName: player.name }];
        }

        targetMsg.reactions = nextReactions;
        broadcastRoom(room);
        break;
      }

      default:
        break;
    }
  });

  socket.on('close', () => {
    removePlayerFromCurrentRoom(socket, wss);
  });
});

httpServer.listen(PORT, () => {
  console.log(`PARSEC multiplayer server listening on http://localhost:${PORT}`);
});

const handleShutdown = () => {
  clearInterval(wsHeartbeatTimer);
  process.exit(0);
};
process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);
