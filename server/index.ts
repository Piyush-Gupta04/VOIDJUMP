import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { ActivityLogger, type SoloRunEndReason } from './activityLogger.ts';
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
  RoomPhase,
  RoomPlayerRoundOutcome,
  RoomSnapshot,
  RoomVisibility,
  RoundResult,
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
}

interface InternalRoom {
  instanceId: string;
  code: string;
  name: string;
  visibility: RoomVisibility;
  difficulty: DifficultyLevel;
  phase: RoomPhase;
  hostId: string;
  players: InternalPlayer[];
  prompts: TriviaPrompt[];
  roundIndex: number;
  roundEndsAt: number | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  revealOutcomes: RoomPlayerRoundOutcome[];
  recentPromptOrder: string[];
}

const rooms = new Map<string, InternalRoom>();
const socketToRoom = new Map<WebSocket, { roomCode: string; playerId: string }>();
const activityLogger = new ActivityLogger();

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

  const outcomes: RoomPlayerRoundOutcome[] = room.players.map((player) => {
    const raw = player.pendingAnswer;
    const evalResult = raw.trim()
      ? evaluateAnswer(prompt, raw)
      : { matched: null, tier: 'misfire' as const, points: 0, lightYears: 0, fuzzyMatched: false };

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
      fuzzyMatched: evalResult.fuzzyMatched,
      fact: evalResult.matched?.fact,
    };
  });

  outcomes.sort((a, b) => b.points - a.points);
  room.revealOutcomes = outcomes;
  room.roundEndsAt = null;
  room.phase = 'reveal';

  activityLogger.recordMatchRound({
    roomInstanceId: room.instanceId,
    roomCode: room.code,
    roundNumber: room.roundIndex + 1,
    promptId: prompt.id,
    category: prompt.category,
    question: prompt.question,
    outcomes,
    standings: room.players.map((p) => ({
      playerId: p.id,
      playerName: p.name,
      totalPoints: p.totalPoints,
      totalLightYears: p.totalLightYears,
    })),
  });

  broadcastRoom(room);
}

function startRound(room: InternalRoom, roundIndex: number): void {
  clearRoomTimer(room);
  room.roundIndex = roundIndex;
  room.phase = 'playing';
  room.revealOutcomes = [];
  room.roundEndsAt = Date.now() + ROUND_DURATION_SECONDS * 1000;

  for (const player of room.players) {
    player.hasSubmitted = false;
    player.pendingAnswer = '';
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
  for (const player of room.players) {
    player.totalPoints = 0;
    player.totalLightYears = 0;
  }

  const host = room.players.find((p) => p.id === room.hostId);
  activityLogger.recordMatchStarted({
    roomInstanceId: room.instanceId,
    roomCode: room.code,
    difficulty: room.difficulty,
    hostId: room.hostId,
    hostName: host?.name ?? 'Host',
    playerNames: room.players.map((p) => p.name),
    totalRounds: room.prompts.length,
  });

  startRound(room, 0);
  broadcastPublicRooms(wss);
}

function removePlayerFromCurrentRoom(
  socket: WebSocket,
  wss: WebSocketServer,
  reason: 'leave_room' | 'disconnect' | 'switched_room' = 'leave_room',
): void {
  const membership = socketToRoom.get(socket);
  if (!membership) return;
  socketToRoom.delete(socket);

  const room = rooms.get(membership.roomCode);
  if (!room) return;

  const leavingPlayer = room.players.find((p) => p.id === membership.playerId);
  room.players = room.players.filter((p) => p.id !== membership.playerId);
  const roomClosed = room.players.length === 0;

  if (leavingPlayer) {
    activityLogger.recordPlayerLeftRoom({
      roomInstanceId: room.instanceId,
      roomCode: room.code,
      playerId: leavingPlayer.id,
      playerName: leavingPlayer.name,
      finalPoints: leavingPlayer.totalPoints,
      finalLightYears: leavingPlayer.totalLightYears,
      roomClosed,
      reason,
    });
  }

  if (roomClosed) {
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
  if (urlPath === '/api/activity' && req.method === 'POST') {
    let body = '';
    let tooLarge = false;
    req.on('data', (chunk) => {
      body += chunk.toString();
      if (body.length > 512 * 1024) {
        tooLarge = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false }));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const payload = JSON.parse(body || '{}') as Record<string, unknown>;
        const playerId = typeof payload.playerId === 'string' ? payload.playerId.trim().slice(0, 64) : null;
        const playerName = typeof payload.playerName === 'string' ? payload.playerName.trim() : '';
        if (playerName) {
          if (payload.type === 'player_seen') {
            activityLogger.recordPlayerSeen(playerName, playerId);
          } else if (payload.type === 'time_ping') {
            activityLogger.recordTimePing({
              playerId,
              playerName,
              deltaSeconds: typeof payload.deltaSeconds === 'number' ? payload.deltaSeconds : 0,
              view: typeof payload.view === 'string' ? payload.view : undefined,
              forcePersist: payload.forcePersist === true,
            });
          } else if (
            payload.type === 'run_started' &&
            typeof payload.runId === 'string' &&
            (payload.mode === 'daily' || payload.mode === 'unlimited') &&
            isValidDifficulty(payload.difficulty)
          ) {
            activityLogger.recordRunStarted({
              runId: payload.runId,
              playerId,
              playerName,
              mode: payload.mode,
              difficulty: payload.difficulty,
              startedAt: typeof payload.startedAt === 'string' ? payload.startedAt : undefined,
            });
          } else if (
            payload.type === 'score_updated' &&
            typeof payload.runId === 'string' &&
            (payload.mode === 'daily' || payload.mode === 'unlimited')
          ) {
            activityLogger.recordSoloScoreUpdated({
              runId: payload.runId,
              playerId,
              playerName,
              mode: payload.mode,
              roundNumber: typeof payload.roundNumber === 'number' ? payload.roundNumber : 1,
              promptId: typeof payload.promptId === 'string' ? payload.promptId.slice(0, 80) : '',
              category: typeof payload.category === 'string' ? payload.category.slice(0, 60) : '',
              question: typeof payload.question === 'string' ? payload.question.slice(0, 300) : '',
              userInput: typeof payload.userInput === 'string' ? payload.userInput.slice(0, 120) : '',
              matchedCanonical:
                typeof payload.matchedCanonical === 'string' ? payload.matchedCanonical.slice(0, 120) : null,
              tier: typeof payload.tier === 'string' ? payload.tier.slice(0, 30) : 'misfire',
              pointsDelta: typeof payload.pointsDelta === 'number' && Number.isFinite(payload.pointsDelta) ? payload.pointsDelta : 0,
              lightYearsDelta:
                typeof payload.lightYearsDelta === 'number' && Number.isFinite(payload.lightYearsDelta)
                  ? payload.lightYearsDelta
                  : 0,
              totalPoints: typeof payload.totalPoints === 'number' && Number.isFinite(payload.totalPoints) ? payload.totalPoints : 0,
              totalLightYears:
                typeof payload.totalLightYears === 'number' && Number.isFinite(payload.totalLightYears)
                  ? payload.totalLightYears
                  : 0,
            });
          } else if (
            payload.type === 'answer_rejected' &&
            (payload.mode === 'daily' || payload.mode === 'unlimited')
          ) {
            activityLogger.recordAnswerRejected({
              playerId,
              playerName,
              roomId: null,
              mode: payload.mode,
              runId: typeof payload.runId === 'string' ? payload.runId.slice(0, 80) : undefined,
              promptId: typeof payload.promptId === 'string' ? payload.promptId.slice(0, 80) : '',
              rejectedInput: typeof payload.rejectedInput === 'string' ? payload.rejectedInput.slice(0, 120) : '',
              suggestion: typeof payload.suggestion === 'string' ? payload.suggestion.slice(0, 120) : null,
            });
          } else if (
            payload.type === 'run_finished' &&
            typeof payload.runId === 'string' &&
            (payload.mode === 'daily' || payload.mode === 'unlimited') &&
            isValidDifficulty(payload.difficulty) &&
            typeof payload.endReason === 'string'
          ) {
            const validReason = (
              ['completed', 'ship_destroyed', 'quit_to_menu', 'restarted', 'page_closed'].includes(
                payload.endReason,
              )
                ? payload.endReason
                : 'completed'
            ) as Exclude<SoloRunEndReason, 'in_progress'>;

            const safeResults = Array.isArray(payload.results)
              ? payload.results
                  .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
                  .slice(0, 500)
                  .map((item) => ({
                    promptId: typeof item.promptId === 'string' ? item.promptId.slice(0, 80) : '',
                    category: (
                      typeof item.category === 'string' ? item.category.slice(0, 60) : 'General Knowledge'
                    ) as RoundResult['category'],
                    question: typeof item.question === 'string' ? item.question.slice(0, 300) : '',
                    userInput: typeof item.userInput === 'string' ? item.userInput.slice(0, 120) : '',
                    matchedCanonical:
                      typeof item.matchedCanonical === 'string' ? item.matchedCanonical.slice(0, 120) : null,
                    tier: (
                      typeof item.tier === 'string' &&
                      ['orbit', 'lunar', 'nebula', 'pulsar', 'singularity', 'misfire'].includes(item.tier)
                        ? item.tier
                        : 'misfire'
                    ) as 'orbit' | 'lunar' | 'nebula' | 'pulsar' | 'singularity' | 'misfire',
                    points: typeof item.points === 'number' && Number.isFinite(item.points) ? item.points : 0,
                    lightYears:
                      typeof item.lightYears === 'number' && Number.isFinite(item.lightYears)
                        ? item.lightYears
                        : 0,
                    timeUsedSeconds:
                      typeof item.timeUsedSeconds === 'number' && Number.isFinite(item.timeUsedSeconds)
                        ? item.timeUsedSeconds
                        : 0,
                    timedOut: item.timedOut === true,
                    fuzzyMatched: item.fuzzyMatched === true,
                    showcaseAnswers: [],
                  }))
              : [];

            activityLogger.recordRunFinished({
              runId: payload.runId,
              playerId,
              playerName,
              mode: payload.mode,
              difficulty: payload.difficulty,
              startedAt: typeof payload.startedAt === 'string' ? payload.startedAt : new Date().toISOString(),
              endedAt: typeof payload.endedAt === 'string' ? payload.endedAt : undefined,
              durationSeconds: typeof payload.durationSeconds === 'number' ? payload.durationSeconds : 0,
              endReason: validReason,
              results: safeResults,
            });
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false }));
      }
    });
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

  if (urlPath === '/api/admin/activity' && req.method === 'GET') {
    const auth = checkAdminAuth(req);
    if (!auth.ok) {
      res.writeHead(auth.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: auth.error }));
      return;
    }
    void activityLogger
      .getAdminSummary()
      .then((summary) => {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(summary));
      })
      .catch((err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Failed to load summary' }));
      });
    return;
  }

  if (urlPath === '/api/admin/logs' && req.method === 'GET') {
    const auth = checkAdminAuth(req);
    if (!auth.ok) {
      res.writeHead(auth.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: auth.error }));
      return;
    }

    const queryStr = (req.url || '').split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const player = params.get('player') || undefined;
    const room = params.get('room') || undefined;
    const eventType = params.get('event_type') || params.get('eventType') || undefined;
    const from = params.get('from') || params.get('startDate') || undefined;
    const to = params.get('to') || params.get('endDate') || undefined;
    const rawLimit = Number(params.get('limit'));
    const rawOffset = Number(params.get('offset'));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, Math.round(rawLimit)) : 100;
    const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.round(rawOffset) : 0;

    void activityLogger
      .listLogs({ player, room, eventType, from, to, limit, offset })
      .then((result) => {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            ...result,
            filters: {
              player: player ?? null,
              room: room ?? null,
              eventType: eventType ?? null,
              from: from ?? null,
              to: to ?? null,
            },
          }),
        );
      })
      .catch((err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Failed to list logs' }));
      });
    return;
  }

  if (urlPath === '/api/admin/activity/stream' && req.method === 'GET') {
    const auth = checkAdminAuth(req);
    if (!auth.ok) {
      res.writeHead(auth.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: auth.error }));
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    void activityLogger
      .getAdminSummary()
      .then((summary) => {
        res.write(`event: snapshot\ndata: ${JSON.stringify(summary)}\n\n`);
      })
      .catch(() => {
        res.write(`event: snapshot\ndata: ${JSON.stringify(activityLogger.getSnapshot())}\n\n`);
      });

    const unsubscribe = activityLogger.subscribe((snapshot) => {
      res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
    });
    const pingTimer = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(pingTimer);
      unsubscribe();
    });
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

function checkAdminAuth(
  req: IncomingMessage,
): { ok: true } | { ok: false; status: number; error: string } {
  const configured = (process.env.ADMIN_KEY || '').trim();
  if (!configured) {
    return {
      ok: false,
      status: 503,
      error: 'Owner live sync is disabled until ADMIN_KEY is set on the server.',
    };
  }
  const headerKey = typeof req.headers['x-admin-key'] === 'string' ? req.headers['x-admin-key'].trim() : '';
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const bearerKey = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const provided = headerKey || bearerKey;
  if (!provided) {
    return { ok: false, status: 401, error: 'Missing admin key.' };
  }
  const expectedBuf = Buffer.from(configured, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    return { ok: false, status: 403, error: 'Invalid admin key.' };
  }
  return { ok: true };
}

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
        removePlayerFromCurrentRoom(socket, wss, 'switched_room');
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
        const instanceId = `${code}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        const room: InternalRoom = {
          instanceId,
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
            },
          ],
          prompts: [],
          roundIndex: 0,
          roundEndsAt: null,
          roundTimer: null,
          revealOutcomes: [],
          recentPromptOrder: [],
        };

        rooms.set(code, room);
        socketToRoom.set(socket, { roomCode: code, playerId });
        activityLogger.recordRoomCreated({
          roomInstanceId: room.instanceId,
          roomCode: room.code,
          roomName: room.name,
          visibility: room.visibility,
          difficulty: room.difficulty,
          hostId: playerId,
          hostName: playerName,
        });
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

        removePlayerFromCurrentRoom(socket, wss, 'switched_room');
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
        });
        socketToRoom.set(socket, { roomCode: room.code, playerId });
        activityLogger.recordRoomJoined({
          roomInstanceId: room.instanceId,
          roomCode: room.code,
          playerId,
          playerName,
          viaInvite: msg.viaInvite === true,
        });
        broadcastRoom(room);
        broadcastPublicRooms(wss);
        break;
      }

      case 'invite_created': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        const player = room?.players.find((p) => p.id === membership.playerId);
        if (!room || !player) return;
        activityLogger.recordInviteShared({
          roomInstanceId: room.instanceId,
          roomCode: room.code,
          roomName: room.name,
          visibility: room.visibility,
          playerId: player.id,
          playerName: player.name,
        });
        break;
      }

      case 'leave_room': {
        removePlayerFromCurrentRoom(socket, wss, 'leave_room');
        sendJson(socket, { type: 'left_room' });
        break;
      }

      case 'set_difficulty': {
        const membership = socketToRoom.get(socket);
        if (!membership) return;
        const room = rooms.get(membership.roomCode);
        if (!room || room.hostId !== membership.playerId) return;
        if (room.phase !== 'waiting' && room.phase !== 'finished') return;
        const host = room.players.find((p) => p.id === membership.playerId);
        if (isValidDifficulty(msg.difficulty)) {
          room.difficulty = msg.difficulty;
          activityLogger.recordRoomDifficultyChanged({
            roomInstanceId: room.instanceId,
            roomCode: room.code,
            playerId: membership.playerId,
            playerName: host?.name ?? 'Host',
            difficulty: room.difficulty,
          });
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
            activityLogger.recordAnswerRejected({
              playerId: player.id,
              playerName: player.name,
              roomId: room.code,
              mode: 'multiplayer',
              promptId: prompt.id,
              rejectedInput: trimmed,
              suggestion: suggestion?.suggestion ?? null,
            });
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
          activityLogger.recordMatchFinished({
            roomInstanceId: room.instanceId,
            roomCode: room.code,
            standings: [...room.players]
              .sort((a, b) => b.totalPoints - a.totalPoints)
              .map((p) => ({
                playerId: p.id,
                playerName: p.name,
                totalPoints: p.totalPoints,
                totalLightYears: p.totalLightYears,
              })),
          });
          broadcastRoom(room);
          broadcastPublicRooms(wss);
        } else {
          startRound(room, room.roundIndex + 1);
        }
        break;
      }

      default:
        break;
    }
  });

  socket.on('close', () => {
    removePlayerFromCurrentRoom(socket, wss, 'disconnect');
  });
});

httpServer.listen(PORT, () => {
  console.log(`PARSEC multiplayer server listening on http://localhost:${PORT}`);
  void activityLogger.runStartupDiagnostics();
});

const handleShutdown = () => {
  void activityLogger.closeActiveRoomsOnShutdown().finally(() => {
    process.exit(0);
  });
};
process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);
