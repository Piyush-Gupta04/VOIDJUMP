import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type {
  DifficultyLevel,
  GameMode,
  RoomPlayerRoundOutcome,
  RoomVisibility,
  RoundResult,
} from '../src/types/game.ts';

export const ACTIVITY_LOG_PATH = resolve(process.cwd(), 'player-activity-log.json');
const MAX_EVENTS = 500;

export type SoloRunEndReason =
  | 'in_progress'
  | 'completed'
  | 'ship_destroyed'
  | 'quit_to_menu'
  | 'restarted'
  | 'page_closed';

export interface PlayerSummaryRecord {
  playerName: string;
  firstSeenAt: string;
  lastSeenAt: string;
  totalTimeSpentSeconds: number;
  totalTimeFormatted: string;
  soloRunsPlayed: number;
  dailyRunsPlayed: number;
  multiplayerRoomsCreated: number;
  multiplayerRoomsJoined: number;
  multiplayerMatchesPlayed: number;
  playedWith: string[];
  bestDistanceLy: number;
  totalDistanceLy: number;
  totalScore: number;
}

export interface RoomParticipantRecord {
  playerId: string;
  playerName: string;
  role: 'host' | 'guest';
  joinedAt: string;
  leftAt: string | null;
  timeInRoomSeconds: number;
  timeInRoomFormatted: string;
  finalPoints: number;
  finalLightYears: number;
}

export interface RoomMatchRoundRecord {
  roundNumber: number;
  promptId: string;
  category: string;
  question: string;
  outcomes: Array<{
    playerName: string;
    answer: string;
    matchedCanonical: string | null;
    tier: string;
    points: number;
    lightYears: number;
  }>;
}

export interface RoomMatchRecord {
  matchNumber: number;
  difficulty: DifficultyLevel;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  players: Array<{
    playerName: string;
    totalPoints: number;
    totalLightYears: number;
  }>;
  rounds: RoomMatchRoundRecord[];
}

export interface RoomActivityRecord {
  roomInstanceId: string;
  roomCode: string;
  roomName: string;
  visibility: RoomVisibility;
  difficulty: DifficultyLevel;
  createdBy: string;
  createdAt: string;
  closedAt: string | null;
  durationSeconds: number;
  durationFormatted: string;
  status: 'active' | 'closed';
  coPlayers: string[];
  participants: RoomParticipantRecord[];
  matches: RoomMatchRecord[];
}

export interface SoloDailyRunRoundRecord {
  roundNumber: number;
  promptId: string;
  category: string;
  question: string;
  userInput: string;
  matchedCanonical: string | null;
  tier: string;
  points: number;
  lightYears: number;
  timeUsedSeconds: number;
  timedOut: boolean;
}

export interface SoloDailyRunRecord {
  runId: string;
  playerName: string;
  mode: GameMode;
  difficulty: DifficultyLevel;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  durationFormatted: string;
  endReason: SoloRunEndReason;
  totalPoints: number;
  totalLightYears: number;
  promptsAttempted: number;
  rounds: SoloDailyRunRoundRecord[];
}

export interface ActivityEventRecord {
  timestamp: string;
  type: string;
  playerName?: string;
  roomCode?: string;
  details: string;
}

export interface ActivityLogFile {
  logSessionId?: string;
  notice: string;
  lastUpdatedAt: string;
  players: Record<string, PlayerSummaryRecord>;
  rooms: RoomActivityRecord[];
  soloAndDailyRuns: SoloDailyRunRecord[];
  events: ActivityEventRecord[];
}

export type SyncCheckpoint = Record<string, Record<string, number>>;

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

function normalizePlayerKey(name: string): string {
  const normalized = name.trim().replace(/\s+/g, ' ').toLowerCase();
  if (normalized === '__proto__' || normalized === 'constructor' || normalized === 'prototype') {
    return `player_${normalized}`;
  }
  return normalized;
}

function cleanPlayerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 24);
}

function addUniqueName(list: string[], candidate: string): void {
  const clean = cleanPlayerName(candidate);
  if (!clean) return;
  const key = normalizePlayerKey(clean);
  if (!list.some((item) => normalizePlayerKey(item) === key)) {
    list.push(clean);
  }
}

function createEmptyLog(nowIso: string): ActivityLogFile {
  return {
    logSessionId: `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    notice: 'Private local game activity log (stored only in the game folder).',
    lastUpdatedAt: nowIso,
    players: {},
    rooms: [],
    soloAndDailyRuns: [],
    events: [],
  };
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function mergeActivityLogs(
  localInput: ActivityLogFile,
  remoteInput: ActivityLogFile,
  checkpointInput: SyncCheckpoint = {},
): { merged: ActivityLogFile; checkpoint: SyncCheckpoint } {
  const local = cloneJson(localInput);
  const remote = cloneJson(remoteInput);
  const checkpoint: SyncCheckpoint = cloneJson(checkpointInput);

  const remoteSessionId = remote.logSessionId || 'remote-default';
  if (!checkpoint[remoteSessionId]) {
    checkpoint[remoteSessionId] = {};
  }

  // Merge rooms by roomInstanceId (prefer latest state)
  const roomMap = new Map<string, RoomActivityRecord>();
  for (const r of local.rooms) {
    roomMap.set(r.roomInstanceId, r);
  }
  for (const r of remote.rooms) {
    const existing = roomMap.get(r.roomInstanceId);
    if (!existing) {
      roomMap.set(r.roomInstanceId, r);
    } else {
      const existingRoundCount = existing.matches.reduce((s, m) => s + m.rounds.length, 0);
      const remoteRoundCount = r.matches.reduce((s, m) => s + m.rounds.length, 0);
      if (
        r.status === 'closed' ||
        r.participants.length > existing.participants.length ||
        r.matches.length > existing.matches.length ||
        remoteRoundCount >= existingRoundCount
      ) {
        roomMap.set(r.roomInstanceId, r);
      }
    }
  }
  const mergedRooms = Array.from(roomMap.values()).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );

  // Merge solo/daily runs by runId
  const runMap = new Map<string, SoloDailyRunRecord>();
  for (const run of local.soloAndDailyRuns) {
    runMap.set(run.runId, run);
  }
  for (const run of remote.soloAndDailyRuns) {
    const existing = runMap.get(run.runId);
    if (!existing) {
      runMap.set(run.runId, run);
    } else if (
      (existing.endReason === 'in_progress' && run.endReason !== 'in_progress') ||
      run.rounds.length >= existing.rounds.length
    ) {
      runMap.set(run.runId, run);
    }
  }
  const mergedRuns = Array.from(runMap.values()).sort((a, b) =>
    a.startedAt.localeCompare(b.startedAt),
  );

  // Merge events deduplicated
  const eventMap = new Map<string, ActivityEventRecord>();
  for (const ev of [...local.events, ...remote.events]) {
    eventMap.set(`${ev.timestamp}|${ev.type}|${ev.details}`, ev);
  }
  const mergedEvents = Array.from(eventMap.values())
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .slice(-MAX_EVENTS);

  // Merge players with delta time tracking so repeated polls never double-count
  const players: Record<string, PlayerSummaryRecord> = { ...local.players };
  for (const [rawKey, rPlayer] of Object.entries(remote.players)) {
    const key = normalizePlayerKey(rPlayer.playerName || rawKey);
    const prevSeenSec = checkpoint[remoteSessionId][key] ?? 0;
    const remoteSec = Math.max(0, Math.round(rPlayer.totalTimeSpentSeconds || 0));
    const deltaSec = remoteSec >= prevSeenSec ? remoteSec - prevSeenSec : remoteSec;
    checkpoint[remoteSessionId][key] = remoteSec;

    const existing = Object.hasOwn(players, key) ? players[key] : undefined;
    if (!existing) {
      players[key] = {
        ...rPlayer,
        totalTimeSpentSeconds: remoteSec,
        totalTimeFormatted: formatDuration(remoteSec),
      };
    } else {
      const nextTime = existing.totalTimeSpentSeconds + deltaSec;
      const mergedPlayedWith = [...existing.playedWith];
      for (const co of rPlayer.playedWith) {
        addUniqueName(mergedPlayedWith, co);
      }
      players[key] = {
        playerName: rPlayer.playerName || existing.playerName,
        firstSeenAt:
          rPlayer.firstSeenAt < existing.firstSeenAt ? rPlayer.firstSeenAt : existing.firstSeenAt,
        lastSeenAt:
          rPlayer.lastSeenAt > existing.lastSeenAt ? rPlayer.lastSeenAt : existing.lastSeenAt,
        totalTimeSpentSeconds: nextTime,
        totalTimeFormatted: formatDuration(nextTime),
        soloRunsPlayed: Math.max(existing.soloRunsPlayed, rPlayer.soloRunsPlayed),
        dailyRunsPlayed: Math.max(existing.dailyRunsPlayed, rPlayer.dailyRunsPlayed),
        multiplayerRoomsCreated: Math.max(
          existing.multiplayerRoomsCreated,
          rPlayer.multiplayerRoomsCreated,
        ),
        multiplayerRoomsJoined: Math.max(
          existing.multiplayerRoomsJoined,
          rPlayer.multiplayerRoomsJoined,
        ),
        multiplayerMatchesPlayed: Math.max(
          existing.multiplayerMatchesPlayed,
          rPlayer.multiplayerMatchesPlayed,
        ),
        playedWith: mergedPlayedWith,
        bestDistanceLy: Math.max(existing.bestDistanceLy, rPlayer.bestDistanceLy),
        totalDistanceLy: Math.max(existing.totalDistanceLy, rPlayer.totalDistanceLy),
        totalScore: Math.max(existing.totalScore, rPlayer.totalScore),
      };
    }
  }

  // Recompute exact run/room counts from deduplicated rooms and solo/daily runs so totals stay accurate across Render restarts
  for (const [key, p] of Object.entries(players)) {
    const soloRuns = mergedRuns.filter(
      (r) => normalizePlayerKey(r.playerName) === key && r.mode === 'unlimited' && r.endReason !== 'in_progress',
    );
    const dailyRuns = mergedRuns.filter(
      (r) => normalizePlayerKey(r.playerName) === key && r.mode === 'daily' && r.endReason !== 'in_progress',
    );
    const createdRooms = mergedRooms.filter((r) => normalizePlayerKey(r.createdBy) === key);
    const joinedRooms = mergedRooms.filter((r) =>
      r.participants.some((part) => normalizePlayerKey(part.playerName) === key && part.role === 'guest'),
    );
    let matchesPlayed = 0;
    let mpDistance = 0;
    let mpScore = 0;
    for (const room of mergedRooms) {
      for (const m of room.matches) {
        if (!m.endedAt) continue;
        const entry = m.players.find((mp) => normalizePlayerKey(mp.playerName) === key);
        if (entry) {
          matchesPlayed += 1;
          mpDistance += entry.totalLightYears;
          mpScore += entry.totalPoints;
        }
      }
      if (room.coPlayers.some((c) => normalizePlayerKey(c) === key)) {
        for (const co of room.coPlayers) {
          if (normalizePlayerKey(co) !== key) {
            addUniqueName(p.playedWith, co);
          }
        }
      }
    }

    const soloDistance = [...soloRuns, ...dailyRuns].reduce((s, r) => s + r.totalLightYears, 0);
    const soloScore = [...soloRuns, ...dailyRuns].reduce((s, r) => s + r.totalPoints, 0);
    const maxRunLy = Math.max(0, ...soloRuns.map((r) => r.totalLightYears), ...dailyRuns.map((r) => r.totalLightYears));

    p.soloRunsPlayed = Math.max(p.soloRunsPlayed, soloRuns.length);
    p.dailyRunsPlayed = Math.max(p.dailyRunsPlayed, dailyRuns.length);
    p.multiplayerRoomsCreated = Math.max(p.multiplayerRoomsCreated, createdRooms.length);
    p.multiplayerRoomsJoined = Math.max(p.multiplayerRoomsJoined, joinedRooms.length);
    p.multiplayerMatchesPlayed = Math.max(p.multiplayerMatchesPlayed, matchesPlayed);
    p.totalDistanceLy = Math.max(p.totalDistanceLy, soloDistance + mpDistance);
    p.totalScore = Math.max(p.totalScore, soloScore + mpScore);
    p.bestDistanceLy = Math.max(p.bestDistanceLy, maxRunLy);
  }

  return {
    merged: {
      logSessionId: local.logSessionId || createEmptyLog(new Date().toISOString()).logSessionId,
      notice: local.notice || 'Private local game activity log (stored only in the game folder).',
      lastUpdatedAt: new Date().toISOString(),
      players,
      rooms: mergedRooms,
      soloAndDailyRuns: mergedRuns,
      events: mergedEvents,
    },
    checkpoint,
  };
}

export class ActivityLogger {
  private readonly filePath: string;
  private data: ActivityLogFile;
  private lastHttpPingMs = new Map<string, number>();
  private listeners = new Set<(snapshot: ActivityLogFile) => void>();

  constructor(filePath: string = ACTIVITY_LOG_PATH) {
    this.filePath = filePath;
    this.data = this.loadOrInit();
    this.persist();
  }

  private loadOrInit(): ActivityLogFile {
    const nowIso = new Date().toISOString();
    if (!existsSync(this.filePath)) {
      return createEmptyLog(nowIso);
    }
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      if (!raw.trim()) return createEmptyLog(nowIso);
      const parsed = JSON.parse(raw) as Partial<ActivityLogFile>;
      return {
        logSessionId:
          typeof parsed.logSessionId === 'string' && parsed.logSessionId
            ? parsed.logSessionId
            : `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        notice: parsed.notice || 'Private local game activity log (stored only in the game folder).',
        lastUpdatedAt: parsed.lastUpdatedAt || nowIso,
        players: parsed.players && typeof parsed.players === 'object' ? parsed.players : {},
        rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
        soloAndDailyRuns: Array.isArray(parsed.soloAndDailyRuns) ? parsed.soloAndDailyRuns : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
      };
    } catch {
      return createEmptyLog(nowIso);
    }
  }

  public getSnapshot(): ActivityLogFile {
    return cloneJson(this.data);
  }

  public subscribe(listener: (snapshot: ActivityLogFile) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private persist(): void {
    this.data.lastUpdatedAt = new Date().toISOString();
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.tmp`;
    writeFileSync(tmpPath, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8');
    renameSync(tmpPath, this.filePath);

    if (this.listeners.size > 0) {
      const snapshot = this.getSnapshot();
      for (const listener of this.listeners) {
        try {
          listener(snapshot);
        } catch {
          // Ignore listener errors
        }
      }
    }
  }

  private ensurePlayer(rawName: string, timestampIso: string): PlayerSummaryRecord | null {
    const clean = cleanPlayerName(rawName);
    if (!clean) return null;
    const key = normalizePlayerKey(clean);
    let existing = Object.hasOwn(this.data.players, key) ? this.data.players[key] : undefined;
    if (!existing) {
      existing = {
        playerName: clean,
        firstSeenAt: timestampIso,
        lastSeenAt: timestampIso,
        totalTimeSpentSeconds: 0,
        totalTimeFormatted: '0s',
        soloRunsPlayed: 0,
        dailyRunsPlayed: 0,
        multiplayerRoomsCreated: 0,
        multiplayerRoomsJoined: 0,
        multiplayerMatchesPlayed: 0,
        playedWith: [],
        bestDistanceLy: 0,
        totalDistanceLy: 0,
        totalScore: 0,
      };
      this.data.players[key] = existing;
      this.pushEvent({
        timestamp: timestampIso,
        type: 'player_registered',
        playerName: clean,
        details: `${clean} entered the game`,
      });
    } else {
      existing.playerName = clean;
      existing.lastSeenAt = timestampIso;
    }
    return existing;
  }

  private pushEvent(evt: ActivityEventRecord): void {
    this.data.events.push(evt);
    if (this.data.events.length > MAX_EVENTS) {
      this.data.events = this.data.events.slice(-MAX_EVENTS);
    }
  }

  private linkCoPlayers(names: string[]): void {
    const nowIso = new Date().toISOString();
    const cleaned = names.map(cleanPlayerName).filter(Boolean);
    for (const name of cleaned) {
      const player = this.ensurePlayer(name, nowIso);
      if (!player) continue;
      for (const other of cleaned) {
        if (normalizePlayerKey(other) !== normalizePlayerKey(name)) {
          addUniqueName(player.playedWith, other);
        }
      }
    }
  }

  public recordPlayerSeen(playerName: string): void {
    const nowIso = new Date().toISOString();
    const player = this.ensurePlayer(playerName, nowIso);
    if (!player) return;
    this.persist();
  }

  public recordTimePing(params: {
    playerName: string;
    deltaSeconds: number;
    view?: string;
  }): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const player = this.ensurePlayer(params.playerName, nowIso);
    if (!player) return;

    const clampedDelta = Math.min(120, Math.max(0, Math.round(params.deltaSeconds)));
    if (clampedDelta > 0) {
      player.totalTimeSpentSeconds += clampedDelta;
      player.totalTimeFormatted = formatDuration(player.totalTimeSpentSeconds);
    }
    player.lastSeenAt = nowIso;
    this.lastHttpPingMs.set(normalizePlayerKey(player.playerName), nowMs);
    this.persist();
  }

  public recordRunStarted(params: {
    runId: string;
    playerName: string;
    mode: GameMode;
    difficulty: DifficultyLevel;
    startedAt?: string;
  }): void {
    const nowIso = params.startedAt || new Date().toISOString();
    const player = this.ensurePlayer(params.playerName, nowIso);
    if (!player) return;

    const existing = this.data.soloAndDailyRuns.find((r) => r.runId === params.runId);
    if (!existing) {
      this.data.soloAndDailyRuns.push({
        runId: params.runId,
        playerName: player.playerName,
        mode: params.mode,
        difficulty: params.difficulty,
        startedAt: nowIso,
        endedAt: null,
        durationSeconds: 0,
        durationFormatted: '0s',
        endReason: 'in_progress',
        totalPoints: 0,
        totalLightYears: 0,
        promptsAttempted: 0,
        rounds: [],
      });
      this.pushEvent({
        timestamp: nowIso,
        type: 'solo_run_started',
        playerName: player.playerName,
        details: `${player.playerName} started ${params.mode === 'unlimited' ? 'Endless Solo' : 'Daily'} (${params.difficulty.toUpperCase()})`,
      });
    }

    this.persist();
  }

  public recordRunFinished(params: {
    runId: string;
    playerName: string;
    mode: GameMode;
    difficulty: DifficultyLevel;
    startedAt: string;
    endedAt?: string;
    durationSeconds: number;
    endReason: Exclude<SoloRunEndReason, 'in_progress'>;
    results: RoundResult[];
  }): void {
    const endedIso = params.endedAt || new Date().toISOString();
    const player = this.ensurePlayer(params.playerName, endedIso);
    if (!player) return;

    const durationSec = Math.max(0, Math.round(params.durationSeconds));
    const totalPoints = params.results.reduce((sum, r) => sum + r.points, 0);
    const totalLightYears = params.results.reduce((sum, r) => sum + r.lightYears, 0);
    const mappedRounds: SoloDailyRunRoundRecord[] = params.results.map((r, i) => ({
      roundNumber: i + 1,
      promptId: r.promptId,
      category: r.category,
      question: r.question,
      userInput: r.userInput,
      matchedCanonical: r.matchedCanonical,
      tier: r.tier,
      points: r.points,
      lightYears: r.lightYears,
      timeUsedSeconds: r.timeUsedSeconds,
      timedOut: r.timedOut,
    }));

    const existing = this.data.soloAndDailyRuns.find((r) => r.runId === params.runId);
    const wasAlreadyCounted = Boolean(existing && existing.endReason !== 'in_progress');

    if (existing) {
      // Avoid overwriting a definitive end reason with page_closed
      if (wasAlreadyCounted && params.endReason === 'page_closed') {
        return;
      }
      existing.endedAt = endedIso;
      existing.durationSeconds = durationSec;
      existing.durationFormatted = formatDuration(durationSec);
      existing.endReason = params.endReason;
      existing.totalPoints = totalPoints;
      existing.totalLightYears = totalLightYears;
      existing.promptsAttempted = mappedRounds.length;
      existing.rounds = mappedRounds;
    } else {
      this.data.soloAndDailyRuns.push({
        runId: params.runId,
        playerName: player.playerName,
        mode: params.mode,
        difficulty: params.difficulty,
        startedAt: params.startedAt || endedIso,
        endedAt: endedIso,
        durationSeconds: durationSec,
        durationFormatted: formatDuration(durationSec),
        endReason: params.endReason,
        totalPoints,
        totalLightYears,
        promptsAttempted: mappedRounds.length,
        rounds: mappedRounds,
      });
    }

    if (!wasAlreadyCounted) {
      if (params.mode === 'daily') {
        player.dailyRunsPlayed += 1;
      } else {
        player.soloRunsPlayed += 1;
      }
      player.bestDistanceLy = Math.max(player.bestDistanceLy, totalLightYears);
      player.totalDistanceLy += totalLightYears;
      player.totalScore += totalPoints;

      this.pushEvent({
        timestamp: endedIso,
        type: 'solo_run_finished',
        playerName: player.playerName,
        details: `${player.playerName} finished ${params.mode === 'unlimited' ? 'Endless Solo' : 'Daily'} (${params.difficulty.toUpperCase()}) [${params.endReason}] — ${totalLightYears.toLocaleString()} LY, ${totalPoints} pts in ${formatDuration(durationSec)}`,
      });
    }

    this.persist();
  }

  public recordRoomCreated(params: {
    roomInstanceId: string;
    roomCode: string;
    roomName: string;
    visibility: RoomVisibility;
    difficulty: DifficultyLevel;
    hostId: string;
    hostName: string;
  }): void {
    const nowIso = new Date().toISOString();
    const player = this.ensurePlayer(params.hostName, nowIso);
    const cleanHost = player?.playerName ?? cleanPlayerName(params.hostName);

    if (player) {
      player.multiplayerRoomsCreated += 1;
    }

    const record: RoomActivityRecord = {
      roomInstanceId: params.roomInstanceId,
      roomCode: params.roomCode,
      roomName: params.roomName,
      visibility: params.visibility,
      difficulty: params.difficulty,
      createdBy: cleanHost,
      createdAt: nowIso,
      closedAt: null,
      durationSeconds: 0,
      durationFormatted: '0s',
      status: 'active',
      coPlayers: [cleanHost],
      participants: [
        {
          playerId: params.hostId,
          playerName: cleanHost,
          role: 'host',
          joinedAt: nowIso,
          leftAt: null,
          timeInRoomSeconds: 0,
          timeInRoomFormatted: '0s',
          finalPoints: 0,
          finalLightYears: 0,
        },
      ],
      matches: [],
    };

    this.data.rooms.push(record);
    this.pushEvent({
      timestamp: nowIso,
      type: 'room_created',
      playerName: cleanHost,
      roomCode: params.roomCode,
      details: `${cleanHost} created ${params.visibility} room "${params.roomName}" (${params.roomCode}, ${params.difficulty.toUpperCase()})`,
    });

    this.persist();
  }

  public recordRoomJoined(params: {
    roomInstanceId: string;
    roomCode: string;
    playerId: string;
    playerName: string;
  }): void {
    const nowIso = new Date().toISOString();
    const player = this.ensurePlayer(params.playerName, nowIso);
    const cleanName = player?.playerName ?? cleanPlayerName(params.playerName);

    if (player) {
      player.multiplayerRoomsJoined += 1;
    }

    const roomRecord = this.data.rooms.find((r) => r.roomInstanceId === params.roomInstanceId);
    if (!roomRecord) {
      this.persist();
      return;
    }

    addUniqueName(roomRecord.coPlayers, cleanName);
    roomRecord.participants.push({
      playerId: params.playerId,
      playerName: cleanName,
      role: 'guest',
      joinedAt: nowIso,
      leftAt: null,
      timeInRoomSeconds: 0,
      timeInRoomFormatted: '0s',
      finalPoints: 0,
      finalLightYears: 0,
    });

    this.linkCoPlayers(roomRecord.coPlayers);

    const others = roomRecord.coPlayers.filter(
      (n) => normalizePlayerKey(n) !== normalizePlayerKey(cleanName),
    );
    this.pushEvent({
      timestamp: nowIso,
      type: 'room_joined',
      playerName: cleanName,
      roomCode: params.roomCode,
      details: `${cleanName} joined room ${params.roomCode} ("${roomRecord.roomName}")${others.length ? ` with ${others.join(', ')}` : ''}`,
    });

    this.persist();
  }

  public recordRoomDifficultyChanged(roomInstanceId: string, difficulty: DifficultyLevel): void {
    const roomRecord = this.data.rooms.find((r) => r.roomInstanceId === roomInstanceId);
    if (!roomRecord) return;
    roomRecord.difficulty = difficulty;
    this.persist();
  }

  public recordMatchStarted(params: {
    roomInstanceId: string;
    roomCode: string;
    difficulty: DifficultyLevel;
    playerNames: string[];
  }): void {
    const nowIso = new Date().toISOString();
    const roomRecord = this.data.rooms.find((r) => r.roomInstanceId === params.roomInstanceId);
    if (!roomRecord) return;

    for (const name of params.playerNames) {
      addUniqueName(roomRecord.coPlayers, name);
    }
    this.linkCoPlayers(roomRecord.coPlayers);

    const matchNumber = roomRecord.matches.length + 1;
    roomRecord.matches.push({
      matchNumber,
      difficulty: params.difficulty,
      startedAt: nowIso,
      endedAt: null,
      durationSeconds: 0,
      players: params.playerNames.map((name) => ({
        playerName: cleanPlayerName(name),
        totalPoints: 0,
        totalLightYears: 0,
      })),
      rounds: [],
    });

    this.pushEvent({
      timestamp: nowIso,
      type: 'match_started',
      roomCode: params.roomCode,
      details: `Match #${matchNumber} started in room ${params.roomCode} (${params.difficulty.toUpperCase()}) with: ${params.playerNames.join(', ')}`,
    });

    this.persist();
  }

  public recordMatchRound(params: {
    roomInstanceId: string;
    roundNumber: number;
    promptId: string;
    category: string;
    question: string;
    outcomes: RoomPlayerRoundOutcome[];
    standings: Array<{ playerId: string; playerName: string; totalPoints: number; totalLightYears: number }>;
  }): void {
    const nowIso = new Date().toISOString();
    const roomRecord = this.data.rooms.find((r) => r.roomInstanceId === params.roomInstanceId);
    if (!roomRecord) return;

    const currentMatch = roomRecord.matches[roomRecord.matches.length - 1];
    if (currentMatch) {
      currentMatch.rounds.push({
        roundNumber: params.roundNumber,
        promptId: params.promptId,
        category: params.category,
        question: params.question,
        outcomes: params.outcomes.map((o) => ({
          playerName: o.playerName,
          answer: o.userInput,
          matchedCanonical: o.matchedCanonical,
          tier: o.tier,
          points: o.points,
          lightYears: o.lightYears,
        })),
      });
      currentMatch.players = params.standings.map((s) => ({
        playerName: s.playerName,
        totalPoints: s.totalPoints,
        totalLightYears: s.totalLightYears,
      }));
    }

    for (const s of params.standings) {
      const part = roomRecord.participants.find((p) => p.playerId === s.playerId);
      if (part) {
        part.finalPoints = s.totalPoints;
        part.finalLightYears = s.totalLightYears;
      }
      const player = this.ensurePlayer(s.playerName, nowIso);
      if (player) {
        player.bestDistanceLy = Math.max(player.bestDistanceLy, s.totalLightYears);
      }
    }

    this.persist();
  }

  public recordMatchFinished(params: {
    roomInstanceId: string;
    roomCode: string;
    standings: Array<{ playerId: string; playerName: string; totalPoints: number; totalLightYears: number }>;
  }): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const roomRecord = this.data.rooms.find((r) => r.roomInstanceId === params.roomInstanceId);
    if (!roomRecord) return;

    const currentMatch = roomRecord.matches[roomRecord.matches.length - 1];
    if (currentMatch && !currentMatch.endedAt) {
      currentMatch.endedAt = nowIso;
      currentMatch.durationSeconds = Math.max(
        0,
        Math.round((nowMs - Date.parse(currentMatch.startedAt)) / 1000),
      );
      currentMatch.players = params.standings.map((s) => ({
        playerName: s.playerName,
        totalPoints: s.totalPoints,
        totalLightYears: s.totalLightYears,
      }));
    }

    for (const s of params.standings) {
      const player = this.ensurePlayer(s.playerName, nowIso);
      if (player) {
        player.multiplayerMatchesPlayed += 1;
        player.bestDistanceLy = Math.max(player.bestDistanceLy, s.totalLightYears);
        player.totalDistanceLy += s.totalLightYears;
        player.totalScore += s.totalPoints;
      }
    }

    const ranking = params.standings
      .map((s) => `${s.playerName} (${s.totalLightYears} LY / ${s.totalPoints} pts)`)
      .join(', ');

    this.pushEvent({
      timestamp: nowIso,
      type: 'match_finished',
      roomCode: params.roomCode,
      details: `Match finished in room ${params.roomCode}: ${ranking}`,
    });

    this.persist();
  }

  public recordPlayerLeftRoom(params: {
    roomInstanceId: string;
    roomCode: string;
    playerId: string;
    finalPoints: number;
    finalLightYears: number;
    roomClosed: boolean;
  }): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const roomRecord = this.data.rooms.find((r) => r.roomInstanceId === params.roomInstanceId);
    if (!roomRecord) return;

    const part = roomRecord.participants.find((p) => p.playerId === params.playerId && !p.leftAt);
    if (part) {
      const joinedMs = Date.parse(part.joinedAt);
      const timeSec = Math.max(0, Math.round((nowMs - joinedMs) / 1000));
      part.leftAt = nowIso;
      part.timeInRoomSeconds = timeSec;
      part.timeInRoomFormatted = formatDuration(timeSec);
      part.finalPoints = Math.max(part.finalPoints, params.finalPoints);
      part.finalLightYears = Math.max(part.finalLightYears, params.finalLightYears);

      const player = this.ensurePlayer(part.playerName, nowIso);
      if (player) {
        const lastPing = this.lastHttpPingMs.get(normalizePlayerKey(part.playerName));
        if (!lastPing || lastPing < joinedMs) {
          player.totalTimeSpentSeconds += timeSec;
          player.totalTimeFormatted = formatDuration(player.totalTimeSpentSeconds);
        }
      }

      this.pushEvent({
        timestamp: nowIso,
        type: 'room_left',
        playerName: part.playerName,
        roomCode: params.roomCode,
        details: `${part.playerName} left room ${params.roomCode} after ${formatDuration(timeSec)}`,
      });
    }

    if (params.roomClosed && roomRecord.status !== 'closed') {
      const createdMs = Date.parse(roomRecord.createdAt);
      const roomDurSec = Math.max(0, Math.round((nowMs - createdMs) / 1000));
      roomRecord.status = 'closed';
      roomRecord.closedAt = nowIso;
      roomRecord.durationSeconds = roomDurSec;
      roomRecord.durationFormatted = formatDuration(roomDurSec);

      this.pushEvent({
        timestamp: nowIso,
        type: 'room_closed',
        roomCode: params.roomCode,
        details: `Room ${params.roomCode} ("${roomRecord.roomName}") closed after ${formatDuration(roomDurSec)}`,
      });
    }

    this.persist();
  }

  public closeActiveRoomsOnShutdown(): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let changed = false;

    for (const roomRecord of this.data.rooms) {
      if (roomRecord.status === 'active') {
        changed = true;
        for (const part of roomRecord.participants) {
          if (!part.leftAt) {
            const joinedMs = Date.parse(part.joinedAt);
            const timeSec = Math.max(0, Math.round((nowMs - joinedMs) / 1000));
            part.leftAt = nowIso;
            part.timeInRoomSeconds = timeSec;
            part.timeInRoomFormatted = formatDuration(timeSec);
          }
        }
        const createdMs = Date.parse(roomRecord.createdAt);
        const roomDurSec = Math.max(0, Math.round((nowMs - createdMs) / 1000));
        roomRecord.status = 'closed';
        roomRecord.closedAt = nowIso;
        roomRecord.durationSeconds = roomDurSec;
        roomRecord.durationFormatted = formatDuration(roomDurSec);
      }
    }

    if (changed) {
      this.persist();
    }
  }
}
