import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DifficultyLevel,
  GameMode,
  RoomPlayerRoundOutcome,
  RoomVisibility,
  RoundResult,
} from '../src/types/game.ts';
import {
  getLastSupabaseTrace,
  getSupabaseClient,
  getSupabaseDiagnostics,
  getSupabaseStatus,
  serializeErrorDetails,
} from './supabaseClient.ts';

const MAX_MEMORY_ROWS = 2000;
const MAX_SUMMARY_EVENTS = 500;
const TIME_LOG_BATCH_SECONDS = 30;

export type SoloRunEndReason =
  | 'in_progress'
  | 'completed'
  | 'ship_destroyed'
  | 'quit_to_menu'
  | 'restarted'
  | 'page_closed';

export type ActivityEventType =
  | 'player_registered'
  | 'player_joined'
  | 'player_left'
  | 'room_created'
  | 'room_deleted'
  | 'invite_created'
  | 'invite_used'
  | 'game_started'
  | 'game_finished'
  | 'score_updated'
  | 'answer_rejected'
  | 'round_revealed'
  | 'difficulty_changed'
  | 'play_time_recorded';

export interface ActivityLogRow {
  id?: string;
  timestamp: string;
  player_id: string | null;
  player_name: string | null;
  room_id: string | null;
  event_type: ActivityEventType | string;
  event_data: Record<string, unknown>;
}

export interface LogQueryFilters {
  player?: string;
  room?: string;
  eventType?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface LogQueryResult {
  source: 'supabase' | 'memory';
  total: number;
  limit: number;
  offset: number;
  logs: ActivityLogRow[];
}

export interface PlayerSummaryRecord {
  playerId: string | null;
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

export interface SoloDailyRunRecord {
  runId: string;
  playerId: string | null;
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
  rounds: Array<{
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
  }>;
}

export interface ActivityEventSummary {
  timestamp: string;
  type: string;
  playerId?: string | null;
  playerName?: string | null;
  roomId?: string | null;
  details: string;
}

export interface ActivitySnapshot {
  storage: 'supabase' | 'memory';
  lastUpdatedAt: string;
  players: Record<string, PlayerSummaryRecord>;
  rooms: RoomActivityRecord[];
  soloAndDailyRuns: SoloDailyRunRecord[];
  events: ActivityEventSummary[];
}

export interface ActivityLogStore {
  readonly kind: 'supabase' | 'memory';
  insertEvents(rows: ActivityLogRow[]): Promise<void>;
  queryLogs(filters: LogQueryFilters): Promise<LogQueryResult>;
  fetchRecentLogs(limit: number): Promise<ActivityLogRow[]>;
  testConnectivity?(): Promise<{ ok: boolean; count: number | null; status: number | null }>;
}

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

function sanitizeFilterToken(raw: string): string {
  return raw.replace(/[,()*%]/g, '').trim().slice(0, 80);
}

export function normalizeDateRangeBound(raw: string, bound: 'start' | 'end'): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return bound === 'start' ? `${trimmed}T00:00:00.000Z` : `${trimmed}T23:59:59.999Z`;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

export class MemoryActivityStore implements ActivityLogStore {
  public readonly kind = 'memory' as const;
  private rows: ActivityLogRow[] = [];
  private seq = 0;

  public async insertEvents(rows: ActivityLogRow[]): Promise<void> {
    for (const r of rows) {
      this.seq += 1;
      this.rows.push({
        ...r,
        id: r.id || `mem-${this.seq}`,
      });
    }
    if (this.rows.length > MAX_MEMORY_ROWS) {
      this.rows = this.rows.slice(-MAX_MEMORY_ROWS);
    }
  }

  public async queryLogs(filters: LogQueryFilters): Promise<LogQueryResult> {
    const limit = Math.min(500, Math.max(1, Math.round(filters.limit ?? 100)));
    const offset = Math.max(0, Math.round(filters.offset ?? 0));
    const playerNeedle = filters.player ? filters.player.trim().toLowerCase() : '';
    const roomNeedle = filters.room ? filters.room.trim().toLowerCase() : '';
    const eventType = filters.eventType ? filters.eventType.trim() : '';
    const fromIso = filters.from ? normalizeDateRangeBound(filters.from, 'start') : null;
    const toIso = filters.to ? normalizeDateRangeBound(filters.to, 'end') : null;

    const filtered = this.rows
      .filter((row) => {
        if (playerNeedle) {
          const nameMatch = (row.player_name || '').toLowerCase().includes(playerNeedle);
          const idMatch = (row.player_id || '').toLowerCase() === playerNeedle;
          if (!nameMatch && !idMatch) return false;
        }
        if (roomNeedle) {
          const roomVal = (row.room_id || '').toLowerCase();
          const metaRoom =
            typeof row.event_data.roomName === 'string'
              ? row.event_data.roomName.toLowerCase()
              : '';
          if (!roomVal.includes(roomNeedle) && !metaRoom.includes(roomNeedle)) {
            return false;
          }
        }
        if (eventType && row.event_type !== eventType) {
          return false;
        }
        if (fromIso && row.timestamp < fromIso) {
          return false;
        }
        if (toIso && row.timestamp > toIso) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    return {
      source: 'memory',
      total: filtered.length,
      limit,
      offset,
      logs: filtered.slice(offset, offset + limit),
    };
  }

  public async fetchRecentLogs(limit: number): Promise<ActivityLogRow[]> {
    const safeLimit = Math.max(1, Math.min(2000, limit));
    return this.rows.slice(-safeLimit);
  }
}

function logSupabaseFailure(
  label: string,
  details: {
    error: unknown;
    status?: number | null;
    statusText?: string | null;
  },
): void {
  const trace = getLastSupabaseTrace();
  const serializedError = serializeErrorDetails(details.error);
  const errorObj =
    details.error && typeof details.error === 'object'
      ? (details.error as { stack?: string; cause?: unknown })
      : null;

  console.error(`[ActivityLogger] ${label}`, {
    error: serializedError,
    stack: errorObj?.stack ?? trace?.stack ?? new Error(label).stack,
    cause:
      (errorObj?.cause !== undefined ? serializeErrorDetails(errorObj.cause) : null) ??
      trace?.cause ??
      null,
    httpStatus: details.status ?? trace?.httpStatus ?? null,
    statusText: details.statusText ?? trace?.statusText ?? null,
    responseBody: trace?.responseBody ?? null,
    requestMethod: trace?.method ?? null,
    requestUrl: trace?.url ?? null,
    traceTimestamp: trace?.timestamp ?? null,
  });
}

export class SupabaseActivityStore implements ActivityLogStore {
  public readonly kind = 'supabase' as const;
  private readonly client: SupabaseClient;
  private readonly cache = new MemoryActivityStore();

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  public async testConnectivity(): Promise<{ ok: boolean; count: number | null; status: number | null }> {
    try {
      const { count, error, status, statusText } = await this.client
        .from('activity_logs')
        .select('*', { count: 'exact', head: true });

      if (error) {
        logSupabaseFailure('Startup connectivity test (select count(*) from activity_logs) failed', {
          error,
          status,
          statusText,
        });
        return { ok: false, count: null, status: status ?? getLastSupabaseTrace()?.httpStatus ?? null };
      }

      console.log(
        '[ActivityLogger] Startup connectivity test passed (select count(*) from activity_logs):',
        { count, status, statusText },
      );
      return { ok: true, count: count ?? 0, status };
    } catch (err) {
      logSupabaseFailure('Startup connectivity test threw exception', { error: err });
      return { ok: false, count: null, status: getLastSupabaseTrace()?.httpStatus ?? null };
    }
  }

  public async insertEvents(rows: ActivityLogRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.cache.insertEvents(rows);

    const payload = rows.map((r) => ({
      timestamp: r.timestamp,
      player_id: r.player_id,
      player_name: r.player_name,
      room_id: r.room_id,
      event_type: r.event_type,
      event_data: r.event_data,
    }));

    try {
      const { error, status, statusText } = await this.client.from('activity_logs').insert(payload);
      if (error) {
        logSupabaseFailure('Failed to insert into Supabase activity_logs', {
          error,
          status,
          statusText,
        });
      }
    } catch (err) {
      logSupabaseFailure('Exception inserting into Supabase activity_logs', { error: err });
    }
  }

  public async queryLogs(filters: LogQueryFilters): Promise<LogQueryResult> {
    const limit = Math.min(500, Math.max(1, Math.round(filters.limit ?? 100)));
    const offset = Math.max(0, Math.round(filters.offset ?? 0));

    let query = this.client
      .from('activity_logs')
      .select('id, timestamp, player_id, player_name, room_id, event_type, event_data', {
        count: 'exact',
      });

    if (filters.player) {
      const safe = sanitizeFilterToken(filters.player);
      if (safe) {
        query = query.or(`player_name.ilike.%${safe}%,player_id.eq.${safe}`);
      }
    }

    if (filters.room) {
      const safe = sanitizeFilterToken(filters.room);
      if (safe) {
        query = query.ilike('room_id', `%${safe}%`);
      }
    }

    if (filters.eventType && filters.eventType.trim()) {
      query = query.eq('event_type', filters.eventType.trim());
    }

    const fromIso = filters.from ? normalizeDateRangeBound(filters.from, 'start') : null;
    if (fromIso) {
      query = query.gte('timestamp', fromIso);
    }

    const toIso = filters.to ? normalizeDateRangeBound(filters.to, 'end') : null;
    if (toIso) {
      query = query.lte('timestamp', toIso);
    }

    try {
      const { data, count, error, status, statusText } = await query
        .order('timestamp', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        logSupabaseFailure('Failed to query Supabase activity_logs', {
          error,
          status,
          statusText,
        });
        return this.cache.queryLogs(filters);
      }

      return {
        source: 'supabase',
        total: count ?? (data?.length ?? 0),
        limit,
        offset,
        logs: (data as ActivityLogRow[] | null) ?? [],
      };
    } catch (err) {
      logSupabaseFailure('Exception querying Supabase activity_logs', { error: err });
      return this.cache.queryLogs(filters);
    }
  }

  public async fetchRecentLogs(limit: number): Promise<ActivityLogRow[]> {
    const safeLimit = Math.max(1, Math.min(2000, limit));
    try {
      const { data, error, status, statusText } = await this.client
        .from('activity_logs')
        .select('id, timestamp, player_id, player_name, room_id, event_type, event_data')
        .order('timestamp', { ascending: false })
        .limit(safeLimit);

      if (error) {
        logSupabaseFailure('Failed to fetch recent Supabase logs', {
          error,
          status,
          statusText,
        });
        return this.cache.fetchRecentLogs(safeLimit);
      }

      const rows = (data as ActivityLogRow[] | null) ?? [];
      return rows.reverse();
    } catch (err) {
      logSupabaseFailure('Exception fetching recent Supabase logs', { error: err });
      return this.cache.fetchRecentLogs(safeLimit);
    }
  }
}

function describeRow(row: ActivityLogRow): string {
  const d = row.event_data || {};
  if (typeof d.summary === 'string' && d.summary) return d.summary;
  const actor = row.player_name || row.player_id || 'Unknown';
  const room = row.room_id ? ` in room ${row.room_id}` : '';
  return `${actor}: ${row.event_type}${room}`;
}

export function buildSnapshotFromRows(
  rows: ActivityLogRow[],
  storage: 'supabase' | 'memory',
): ActivitySnapshot {
  const players: Record<string, PlayerSummaryRecord> = {};
  const roomMap = new Map<string, RoomActivityRecord>();
  const runMap = new Map<string, SoloDailyRunRecord>();
  const events: ActivityEventSummary[] = [];

  const ensurePlayer = (
    name: string | null,
    playerId: string | null,
    ts: string,
  ): PlayerSummaryRecord | null => {
    const clean = name ? cleanPlayerName(name) : '';
    if (!clean) return null;
    const key = normalizePlayerKey(clean);
    let rec = Object.hasOwn(players, key) ? players[key] : undefined;
    if (!rec) {
      rec = {
        playerId: playerId || null,
        playerName: clean,
        firstSeenAt: ts,
        lastSeenAt: ts,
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
      players[key] = rec;
    } else {
      rec.playerName = clean;
      if (playerId && !rec.playerId) rec.playerId = playerId;
      if (ts < rec.firstSeenAt) rec.firstSeenAt = ts;
      if (ts > rec.lastSeenAt) rec.lastSeenAt = ts;
    }
    return rec;
  };

  for (const row of rows) {
    const ts = row.timestamp;
    const d = row.event_data || {};
    const player = ensurePlayer(row.player_name, row.player_id, ts);

    events.push({
      timestamp: ts,
      type: row.event_type,
      playerId: row.player_id,
      playerName: row.player_name,
      roomId: row.room_id,
      details: describeRow(row),
    });

    switch (row.event_type) {
      case 'play_time_recorded': {
        if (player && typeof d.deltaSeconds === 'number') {
          player.totalTimeSpentSeconds += Math.max(0, Math.round(d.deltaSeconds));
          player.totalTimeFormatted = formatDuration(player.totalTimeSpentSeconds);
        }
        break;
      }

      case 'room_created': {
        const instanceId =
          typeof d.roomInstanceId === 'string' ? d.roomInstanceId : `${row.room_id || 'room'}-${ts}`;
        const hostName = row.player_name || (typeof d.hostName === 'string' ? d.hostName : 'Host');
        const roomRec: RoomActivityRecord = {
          roomInstanceId: instanceId,
          roomCode: row.room_id || (typeof d.roomCode === 'string' ? d.roomCode : ''),
          roomName: typeof d.roomName === 'string' ? d.roomName : `${hostName}'s Room`,
          visibility: d.visibility === 'private' ? 'private' : 'public',
          difficulty:
            d.difficulty === 'easy' || d.difficulty === 'medium' || d.difficulty === 'hard' || d.difficulty === 'abyss'
              ? d.difficulty
              : 'medium',
          createdBy: hostName,
          createdAt: ts,
          closedAt: null,
          durationSeconds: 0,
          durationFormatted: '0s',
          status: 'active',
          coPlayers: [hostName],
          participants: [
            {
              playerId: row.player_id || 'host',
              playerName: hostName,
              role: 'host',
              joinedAt: ts,
              leftAt: null,
              timeInRoomSeconds: 0,
              timeInRoomFormatted: '0s',
              finalPoints: 0,
              finalLightYears: 0,
            },
          ],
          matches: [],
        };
        roomMap.set(instanceId, roomRec);
        if (player) player.multiplayerRoomsCreated += 1;
        break;
      }

      case 'player_joined': {
        const instanceId = typeof d.roomInstanceId === 'string' ? d.roomInstanceId : '';
        const roomRec = instanceId ? roomMap.get(instanceId) : undefined;
        if (player) player.multiplayerRoomsJoined += 1;
        if (roomRec && row.player_name) {
          addUniqueName(roomRec.coPlayers, row.player_name);
          roomRec.participants.push({
            playerId: row.player_id || 'guest',
            playerName: row.player_name,
            role: 'guest',
            joinedAt: ts,
            leftAt: null,
            timeInRoomSeconds: 0,
            timeInRoomFormatted: '0s',
            finalPoints: 0,
            finalLightYears: 0,
          });
          for (const co of roomRec.coPlayers) {
            const pRec = ensurePlayer(co, null, ts);
            if (!pRec) continue;
            for (const other of roomRec.coPlayers) {
              if (normalizePlayerKey(other) !== normalizePlayerKey(co)) {
                addUniqueName(pRec.playedWith, other);
              }
            }
          }
        }
        break;
      }

      case 'difficulty_changed': {
        const instanceId = typeof d.roomInstanceId === 'string' ? d.roomInstanceId : '';
        const roomRec = instanceId ? roomMap.get(instanceId) : undefined;
        if (
          roomRec &&
          (d.difficulty === 'easy' || d.difficulty === 'medium' || d.difficulty === 'hard' || d.difficulty === 'abyss')
        ) {
          roomRec.difficulty = d.difficulty;
        }
        break;
      }

      case 'player_left': {
        const instanceId = typeof d.roomInstanceId === 'string' ? d.roomInstanceId : '';
        const roomRec = instanceId ? roomMap.get(instanceId) : undefined;
        if (roomRec && row.player_id) {
          const part = roomRec.participants.find((p) => p.playerId === row.player_id && !p.leftAt);
          if (part) {
            const timeSec =
              typeof d.timeInRoomSeconds === 'number' ? Math.max(0, Math.round(d.timeInRoomSeconds)) : 0;
            part.leftAt = ts;
            part.timeInRoomSeconds = timeSec;
            part.timeInRoomFormatted = formatDuration(timeSec);
            if (typeof d.finalPoints === 'number') part.finalPoints = Math.max(part.finalPoints, d.finalPoints);
            if (typeof d.finalLightYears === 'number') {
              part.finalLightYears = Math.max(part.finalLightYears, d.finalLightYears);
            }
          }
        }
        break;
      }

      case 'room_deleted': {
        const instanceId = typeof d.roomInstanceId === 'string' ? d.roomInstanceId : '';
        const roomRec = instanceId ? roomMap.get(instanceId) : undefined;
        if (roomRec) {
          const dur = typeof d.durationSeconds === 'number' ? Math.max(0, Math.round(d.durationSeconds)) : 0;
          roomRec.status = 'closed';
          roomRec.closedAt = ts;
          roomRec.durationSeconds = dur;
          roomRec.durationFormatted = formatDuration(dur);
        }
        break;
      }

      case 'score_updated': {
        const lyDelta = typeof d.lightYearsDelta === 'number' ? d.lightYearsDelta : 0;
        const ptsDelta = typeof d.pointsDelta === 'number' ? d.pointsDelta : 0;
        const totalLy = typeof d.totalLightYears === 'number' ? d.totalLightYears : lyDelta;
        if (player) {
          player.bestDistanceLy = Math.max(player.bestDistanceLy, totalLy);
          if (d.mode === 'multiplayer') {
            player.totalDistanceLy += lyDelta;
            player.totalScore += ptsDelta;
          }
        }
        break;
      }

      case 'game_started': {
        if (d.mode === 'daily' || d.mode === 'unlimited') {
          const runId = typeof d.runId === 'string' ? d.runId : `run-${ts}`;
          runMap.set(runId, {
            runId,
            playerId: row.player_id,
            playerName: row.player_name || 'Player',
            mode: d.mode,
            difficulty:
              d.difficulty === 'easy' || d.difficulty === 'medium' || d.difficulty === 'hard' || d.difficulty === 'abyss'
                ? d.difficulty
                : 'medium',
            startedAt: ts,
            endedAt: null,
            durationSeconds: 0,
            durationFormatted: '0s',
            endReason: 'in_progress',
            totalPoints: 0,
            totalLightYears: 0,
            promptsAttempted: 0,
            rounds: [],
          });
        } else if (d.mode === 'multiplayer') {
          const instanceId = typeof d.roomInstanceId === 'string' ? d.roomInstanceId : '';
          const roomRec = instanceId ? roomMap.get(instanceId) : undefined;
          if (roomRec) {
            const pNames = Array.isArray(d.players)
              ? d.players.filter((x): x is string => typeof x === 'string')
              : roomRec.coPlayers;
            roomRec.matches.push({
              matchNumber: typeof d.matchNumber === 'number' ? d.matchNumber : roomRec.matches.length + 1,
              difficulty: roomRec.difficulty,
              startedAt: ts,
              endedAt: null,
              durationSeconds: 0,
              players: pNames.map((n) => ({ playerName: n, totalPoints: 0, totalLightYears: 0 })),
              rounds: [],
            });
          }
        }
        break;
      }

      case 'round_revealed': {
        const instanceId = typeof d.roomInstanceId === 'string' ? d.roomInstanceId : '';
        const roomRec = instanceId ? roomMap.get(instanceId) : undefined;
        const currentMatch = roomRec?.matches[roomRec.matches.length - 1];
        if (currentMatch && Array.isArray(d.outcomes)) {
          currentMatch.rounds.push({
            roundNumber: typeof d.roundNumber === 'number' ? d.roundNumber : currentMatch.rounds.length + 1,
            promptId: typeof d.promptId === 'string' ? d.promptId : '',
            category: typeof d.category === 'string' ? d.category : '',
            question: typeof d.question === 'string' ? d.question : '',
            outcomes: d.outcomes as RoomMatchRoundRecord['outcomes'],
          });
          if (Array.isArray(d.standings)) {
            currentMatch.players = d.standings as RoomMatchRecord['players'];
          }
        }
        break;
      }

      case 'game_finished': {
        if (d.mode === 'daily' || d.mode === 'unlimited') {
          const runId = typeof d.runId === 'string' ? d.runId : `run-${ts}`;
          const existing = runMap.get(runId);
          const dur = typeof d.durationSeconds === 'number' ? Math.max(0, Math.round(d.durationSeconds)) : 0;
          const totalPts = typeof d.totalPoints === 'number' ? d.totalPoints : 0;
          const totalLy = typeof d.totalLightYears === 'number' ? d.totalLightYears : 0;
          const rounds = Array.isArray(d.rounds)
            ? (d.rounds as SoloDailyRunRecord['rounds'])
            : [];
          const endReason = (
            typeof d.endReason === 'string' ? d.endReason : 'completed'
          ) as SoloRunEndReason;
          const wasCounted = Boolean(existing && existing.endReason !== 'in_progress');

          runMap.set(runId, {
            runId,
            playerId: row.player_id || existing?.playerId || null,
            playerName: row.player_name || existing?.playerName || 'Player',
            mode: d.mode,
            difficulty: existing?.difficulty || 'medium',
            startedAt: existing?.startedAt || ts,
            endedAt: ts,
            durationSeconds: dur,
            durationFormatted: formatDuration(dur),
            endReason,
            totalPoints: totalPts,
            totalLightYears: totalLy,
            promptsAttempted: rounds.length,
            rounds,
          });

          if (!wasCounted && player) {
            if (d.mode === 'daily') player.dailyRunsPlayed += 1;
            else player.soloRunsPlayed += 1;
            player.bestDistanceLy = Math.max(player.bestDistanceLy, totalLy);
            player.totalDistanceLy += totalLy;
            player.totalScore += totalPts;
          }
        } else if (d.mode === 'multiplayer') {
          const instanceId = typeof d.roomInstanceId === 'string' ? d.roomInstanceId : '';
          const roomRec = instanceId ? roomMap.get(instanceId) : undefined;
          const currentMatch = roomRec?.matches[roomRec.matches.length - 1];
          if (currentMatch) {
            currentMatch.endedAt = ts;
            currentMatch.durationSeconds =
              typeof d.durationSeconds === 'number' ? Math.max(0, Math.round(d.durationSeconds)) : 0;
            if (Array.isArray(d.standings)) {
              currentMatch.players = d.standings as RoomMatchRecord['players'];
              for (const st of d.standings as Array<{ playerName?: string; totalLightYears?: number }>) {
                if (typeof st.playerName === 'string') {
                  const pRec = ensurePlayer(st.playerName, null, ts);
                  if (pRec) {
                    pRec.multiplayerMatchesPlayed += 1;
                    pRec.bestDistanceLy = Math.max(pRec.bestDistanceLy, st.totalLightYears ?? 0);
                  }
                }
              }
            }
          }
        }
        break;
      }

      default:
        break;
    }
  }

  return {
    storage,
    lastUpdatedAt: events.length > 0 ? events[events.length - 1].timestamp : new Date().toISOString(),
    players,
    rooms: Array.from(roomMap.values()),
    soloAndDailyRuns: Array.from(runMap.values()),
    events: events.slice(-MAX_SUMMARY_EVENTS),
  };
}

export class ActivityLogger {
  private readonly store: ActivityLogStore;
  private writeQueue: Promise<void> = Promise.resolve();
  private listeners = new Set<(snapshot: ActivitySnapshot) => void>();
  private recentRows: ActivityLogRow[] = [];
  private activeRoomMeta = new Map<
    string,
    {
      roomCode: string;
      roomName: string;
      createdAtMs: number;
      hostName: string;
      coPlayers: string[];
      matchesPlayed: number;
      currentMatchNumber: number;
      currentMatchStartedAtMs: number | null;
      participants: Map<string, { playerId: string; playerName: string; role: 'host' | 'guest'; joinedAtMs: number }>;
    }
  >();
  private lastHttpPingMs = new Map<string, number>();
  private pendingTimeSeconds = new Map<string, { playerId: string | null; playerName: string; seconds: number }>();

  constructor(customStore?: ActivityLogStore) {
    if (customStore) {
      this.store = customStore;
    } else {
      const supabase = getSupabaseClient();
      const status = getSupabaseStatus();
      if (supabase) {
        this.store = new SupabaseActivityStore(supabase);
        console.log(`[ActivityLogger] Supabase server-side logging enabled (${status.keyMode} key).`);
      } else {
        this.store = new MemoryActivityStore();
        console.warn(
          '[ActivityLogger] SUPABASE_URL or key is not set; using in-memory fallback only.',
        );
      }
    }
  }

  public getStorageKind(): 'supabase' | 'memory' {
    return this.store.kind;
  }

  public async runStartupDiagnostics(): Promise<void> {
    const diag = getSupabaseDiagnostics();
    console.log('[ActivityLogger] Startup Supabase diagnostics:', {
      supabaseUrlPresent: diag.hasSupabaseUrl,
      supabaseServiceRoleKeyPresent: diag.hasServiceRoleKey,
      supabaseAnonKeyPresent: diag.hasAnonKey,
      keyMode: diag.keyMode,
      hostname: diag.hostname,
      urlValid: diag.urlValid,
      urlParseError: diag.urlParseError,
      nodeVersion: process.version,
    });

    if (this.store.testConnectivity) {
      await this.store.testConnectivity();
    }
  }

  public subscribe(listener: (snapshot: ActivitySnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): ActivitySnapshot {
    return buildSnapshotFromRows(this.recentRows, this.store.kind);
  }

  public async getAdminSummary(): Promise<ActivitySnapshot> {
    if (this.store.kind === 'supabase') {
      const rows = await this.store.fetchRecentLogs(1000);
      return buildSnapshotFromRows(rows, 'supabase');
    }
    return this.getSnapshot();
  }

  public async listLogs(filters: LogQueryFilters): Promise<LogQueryResult> {
    await this.flush();
    return this.store.queryLogs(filters);
  }

  public async flush(): Promise<void> {
    await this.writeQueue;
  }

  private emit(rows: ActivityLogRow[]): void {
    if (rows.length === 0) return;

    for (const row of rows) {
      this.recentRows.push(row);
    }
    if (this.recentRows.length > MAX_MEMORY_ROWS) {
      this.recentRows = this.recentRows.slice(-MAX_MEMORY_ROWS);
    }

    this.writeQueue = this.writeQueue
      .then(() => this.store.insertEvents(rows))
      .catch((err) => {
        console.error('[ActivityLogger] Unexpected write failure:', err);
      });

    if (this.listeners.size > 0) {
      const snapshot = this.getSnapshot();
      for (const listener of this.listeners) {
        try {
          listener(snapshot);
        } catch {
          // Ignore listener failure
        }
      }
    }
  }

  public recordPlayerSeen(playerName: string, playerId: string | null = null): void {
    const clean = cleanPlayerName(playerName);
    if (!clean) return;
    this.emit([
      {
        timestamp: new Date().toISOString(),
        player_id: playerId,
        player_name: clean,
        room_id: null,
        event_type: 'player_registered',
        event_data: {
          summary: `${clean} entered the game`,
        },
      },
    ]);
  }

  public recordTimePing(params: {
    playerId?: string | null;
    playerName: string;
    deltaSeconds: number;
    view?: string;
    forcePersist?: boolean;
  }): void {
    const clean = cleanPlayerName(params.playerName);
    if (!clean) return;

    const clamped = Math.min(180, Math.max(0, Math.round(params.deltaSeconds)));
    if (clamped <= 0) return;

    const key = normalizePlayerKey(clean);
    this.lastHttpPingMs.set(key, Date.now());

    const acc = this.pendingTimeSeconds.get(key) || {
      playerId: params.playerId ?? null,
      playerName: clean,
      seconds: 0,
    };
    acc.playerName = clean;
    if (params.playerId) acc.playerId = params.playerId;
    acc.seconds += clamped;
    this.pendingTimeSeconds.set(key, acc);

    if (acc.seconds >= TIME_LOG_BATCH_SECONDS || params.forcePersist) {
      const toFlush = acc.seconds;
      acc.seconds = 0;
      this.emit([
        {
          timestamp: new Date().toISOString(),
          player_id: acc.playerId,
          player_name: clean,
          room_id: null,
          event_type: 'play_time_recorded',
          event_data: {
            deltaSeconds: toFlush,
            view: params.view || 'active',
            summary: `${clean} played ${formatDuration(toFlush)} (${params.view || 'active'})`,
          },
        },
      ]);
    }
  }

  public recordRunStarted(params: {
    runId: string;
    playerId?: string | null;
    playerName: string;
    mode: GameMode;
    difficulty: DifficultyLevel;
    startedAt?: string;
  }): void {
    const clean = cleanPlayerName(params.playerName);
    if (!clean) return;
    const modeLabel = params.mode === 'unlimited' ? 'Endless Solo' : 'Daily';
    this.emit([
      {
        timestamp: params.startedAt || new Date().toISOString(),
        player_id: params.playerId ?? null,
        player_name: clean,
        room_id: null,
        event_type: 'game_started',
        event_data: {
          mode: params.mode,
          runId: params.runId,
          difficulty: params.difficulty,
          summary: `${clean} started ${modeLabel} (${params.difficulty.toUpperCase()})`,
        },
      },
    ]);
  }

  public recordSoloScoreUpdated(params: {
    runId: string;
    playerId?: string | null;
    playerName: string;
    mode: GameMode;
    roundNumber: number;
    promptId: string;
    category: string;
    question: string;
    userInput: string;
    matchedCanonical: string | null;
    tier: string;
    pointsDelta: number;
    lightYearsDelta: number;
    totalPoints: number;
    totalLightYears: number;
  }): void {
    const clean = cleanPlayerName(params.playerName);
    if (!clean) return;
    this.emit([
      {
        timestamp: new Date().toISOString(),
        player_id: params.playerId ?? null,
        player_name: clean,
        room_id: null,
        event_type: 'score_updated',
        event_data: {
          mode: params.mode,
          runId: params.runId,
          roundNumber: params.roundNumber,
          promptId: params.promptId,
          category: params.category,
          question: params.question,
          answer: params.userInput,
          matchedCanonical: params.matchedCanonical,
          tier: params.tier,
          pointsDelta: params.pointsDelta,
          lightYearsDelta: params.lightYearsDelta,
          totalPoints: params.totalPoints,
          totalLightYears: params.totalLightYears,
          summary: `${clean} scored +${params.pointsDelta} pts (+${params.lightYearsDelta} LY, ${params.tier}) on "${params.userInput || '(timeout)'}"`,
        },
      },
    ]);
  }

  public recordAnswerRejected(params: {
    playerId?: string | null;
    playerName: string;
    roomId?: string | null;
    mode: GameMode | 'multiplayer';
    runId?: string;
    promptId: string;
    rejectedInput: string;
    suggestion: string | null;
  }): void {
    const clean = cleanPlayerName(params.playerName);
    if (!clean) return;
    this.emit([
      {
        timestamp: new Date().toISOString(),
        player_id: params.playerId ?? null,
        player_name: clean,
        room_id: params.roomId ?? null,
        event_type: 'answer_rejected',
        event_data: {
          mode: params.mode,
          runId: params.runId ?? null,
          promptId: params.promptId,
          rejectedInput: params.rejectedInput,
          suggestion: params.suggestion,
          summary: `${clean} guessed "${params.rejectedInput}" (rejected${params.suggestion ? `, suggested "${params.suggestion}"` : ''})`,
        },
      },
    ]);
  }

  public recordRunFinished(params: {
    runId: string;
    playerId?: string | null;
    playerName: string;
    mode: GameMode;
    difficulty: DifficultyLevel;
    startedAt: string;
    endedAt?: string;
    durationSeconds: number;
    endReason: Exclude<SoloRunEndReason, 'in_progress'>;
    results: RoundResult[];
  }): void {
    const clean = cleanPlayerName(params.playerName);
    if (!clean) return;

    const totalPoints = params.results.reduce((s, r) => s + r.points, 0);
    const totalLightYears = params.results.reduce((s, r) => s + r.lightYears, 0);
    const durationSec = Math.max(0, Math.round(params.durationSeconds));
    const modeLabel = params.mode === 'unlimited' ? 'Endless Solo' : 'Daily';

    const compactRounds = params.results.map((r, i) => ({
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

    this.emit([
      {
        timestamp: params.endedAt || new Date().toISOString(),
        player_id: params.playerId ?? null,
        player_name: clean,
        room_id: null,
        event_type: 'game_finished',
        event_data: {
          mode: params.mode,
          runId: params.runId,
          difficulty: params.difficulty,
          startedAt: params.startedAt,
          durationSeconds: durationSec,
          durationFormatted: formatDuration(durationSec),
          endReason: params.endReason,
          totalPoints,
          totalLightYears,
          promptsAttempted: compactRounds.length,
          rounds: compactRounds,
          summary: `${clean} finished ${modeLabel} [${params.endReason}] — ${totalLightYears.toLocaleString()} LY, ${totalPoints} pts in ${formatDuration(durationSec)}`,
        },
      },
    ]);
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
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cleanHost = cleanPlayerName(params.hostName) || 'Host';

    const participants = new Map<
      string,
      { playerId: string; playerName: string; role: 'host' | 'guest'; joinedAtMs: number }
    >();
    participants.set(params.hostId, {
      playerId: params.hostId,
      playerName: cleanHost,
      role: 'host',
      joinedAtMs: nowMs,
    });

    this.activeRoomMeta.set(params.roomInstanceId, {
      roomCode: params.roomCode,
      roomName: params.roomName,
      createdAtMs: nowMs,
      hostName: cleanHost,
      coPlayers: [cleanHost],
      matchesPlayed: 0,
      currentMatchNumber: 0,
      currentMatchStartedAtMs: null,
      participants,
    });

    this.emit([
      {
        timestamp: nowIso,
        player_id: params.hostId,
        player_name: cleanHost,
        room_id: params.roomCode,
        event_type: 'room_created',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          roomCode: params.roomCode,
          roomName: params.roomName,
          visibility: params.visibility,
          difficulty: params.difficulty,
          hostId: params.hostId,
          hostName: cleanHost,
          summary: `${cleanHost} created ${params.visibility} room "${params.roomName}" (${params.roomCode}, ${params.difficulty.toUpperCase()})`,
        },
      },
      {
        timestamp: nowIso,
        player_id: params.hostId,
        player_name: cleanHost,
        room_id: params.roomCode,
        event_type: 'invite_created',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          inviteCode: params.roomCode,
          roomName: params.roomName,
          visibility: params.visibility,
          source: 'room_created',
          summary: `Invite code ${params.roomCode} created by ${cleanHost} for "${params.roomName}"`,
        },
      },
    ]);
  }

  public recordInviteShared(params: {
    roomInstanceId: string;
    roomCode: string;
    roomName: string;
    visibility: RoomVisibility;
    playerId: string;
    playerName: string;
  }): void {
    const clean = cleanPlayerName(params.playerName) || 'Host';
    this.emit([
      {
        timestamp: new Date().toISOString(),
        player_id: params.playerId,
        player_name: clean,
        room_id: params.roomCode,
        event_type: 'invite_created',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          inviteCode: params.roomCode,
          roomName: params.roomName,
          visibility: params.visibility,
          source: 'copy_button',
          summary: `${clean} copied invite link for room ${params.roomCode} ("${params.roomName}")`,
        },
      },
    ]);
  }

  public recordRoomJoined(params: {
    roomInstanceId: string;
    roomCode: string;
    playerId: string;
    playerName: string;
    viaInvite?: boolean;
  }): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cleanName = cleanPlayerName(params.playerName) || 'Explorer';
    const meta = this.activeRoomMeta.get(params.roomInstanceId);

    if (meta) {
      addUniqueName(meta.coPlayers, cleanName);
      meta.participants.set(params.playerId, {
        playerId: params.playerId,
        playerName: cleanName,
        role: 'guest',
        joinedAtMs: nowMs,
      });
    }

    const others = meta
      ? meta.coPlayers.filter((n) => normalizePlayerKey(n) !== normalizePlayerKey(cleanName))
      : [];

    const rows: ActivityLogRow[] = [
      {
        timestamp: nowIso,
        player_id: params.playerId,
        player_name: cleanName,
        room_id: params.roomCode,
        event_type: 'player_joined',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          roomName: meta?.roomName ?? params.roomCode,
          role: 'guest',
          coPlayers: meta?.coPlayers ?? [cleanName],
          viaInvite: Boolean(params.viaInvite),
          summary: `${cleanName} joined room ${params.roomCode}${others.length ? ` with ${others.join(', ')}` : ''}`,
        },
      },
    ];

    if (params.viaInvite) {
      rows.push({
        timestamp: nowIso,
        player_id: params.playerId,
        player_name: cleanName,
        room_id: params.roomCode,
        event_type: 'invite_used',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          inviteCode: params.roomCode,
          roomName: meta?.roomName ?? params.roomCode,
          hostName: meta?.hostName ?? null,
          summary: `${cleanName} joined room ${params.roomCode} using invite link`,
        },
      });
    }

    this.emit(rows);
  }

  public recordRoomDifficultyChanged(params: {
    roomInstanceId: string;
    roomCode: string;
    playerId: string;
    playerName: string;
    difficulty: DifficultyLevel;
  }): void {
    const clean = cleanPlayerName(params.playerName) || 'Host';
    this.emit([
      {
        timestamp: new Date().toISOString(),
        player_id: params.playerId,
        player_name: clean,
        room_id: params.roomCode,
        event_type: 'difficulty_changed',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          difficulty: params.difficulty,
          summary: `${clean} changed room ${params.roomCode} level to ${params.difficulty.toUpperCase()}`,
        },
      },
    ]);
  }

  public recordMatchStarted(params: {
    roomInstanceId: string;
    roomCode: string;
    difficulty: DifficultyLevel;
    hostId: string;
    hostName: string;
    playerNames: string[];
    totalRounds: number;
  }): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const meta = this.activeRoomMeta.get(params.roomInstanceId);
    let matchNumber = 1;

    if (meta) {
      meta.currentMatchNumber += 1;
      matchNumber = meta.currentMatchNumber;
      meta.currentMatchStartedAtMs = nowMs;
      for (const n of params.playerNames) addUniqueName(meta.coPlayers, n);
    }

    this.emit([
      {
        timestamp: nowIso,
        player_id: params.hostId,
        player_name: cleanPlayerName(params.hostName) || 'Host',
        room_id: params.roomCode,
        event_type: 'game_started',
        event_data: {
          mode: 'multiplayer',
          roomInstanceId: params.roomInstanceId,
          matchNumber,
          difficulty: params.difficulty,
          players: params.playerNames,
          totalRounds: params.totalRounds,
          summary: `Match #${matchNumber} started in room ${params.roomCode} (${params.difficulty.toUpperCase()}) with: ${params.playerNames.join(', ')}`,
        },
      },
    ]);
  }

  public recordMatchRound(params: {
    roomInstanceId: string;
    roomCode: string;
    roundNumber: number;
    promptId: string;
    category: string;
    question: string;
    outcomes: RoomPlayerRoundOutcome[];
    standings: Array<{ playerId: string; playerName: string; totalPoints: number; totalLightYears: number }>;
  }): void {
    const nowIso = new Date().toISOString();
    const meta = this.activeRoomMeta.get(params.roomInstanceId);
    const matchNumber = meta?.currentMatchNumber || 1;

    const rows: ActivityLogRow[] = [];

    for (const o of params.outcomes) {
      const standing = params.standings.find((s) => s.playerId === o.playerId);
      rows.push({
        timestamp: nowIso,
        player_id: o.playerId,
        player_name: o.playerName,
        room_id: params.roomCode,
        event_type: 'score_updated',
        event_data: {
          mode: 'multiplayer',
          roomInstanceId: params.roomInstanceId,
          matchNumber,
          roundNumber: params.roundNumber,
          promptId: params.promptId,
          answer: o.userInput,
          matchedCanonical: o.matchedCanonical,
          tier: o.tier,
          pointsDelta: o.points,
          lightYearsDelta: o.lightYears,
          totalPoints: standing?.totalPoints ?? o.points,
          totalLightYears: standing?.totalLightYears ?? o.lightYears,
          summary: `${o.playerName} scored +${o.points} pts (+${o.lightYears} LY, ${o.tier}) on round ${params.roundNumber} in ${params.roomCode}`,
        },
      });
    }

    rows.push({
      timestamp: nowIso,
      player_id: null,
      player_name: null,
      room_id: params.roomCode,
      event_type: 'round_revealed',
      event_data: {
        roomInstanceId: params.roomInstanceId,
        matchNumber,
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
        standings: params.standings.map((s) => ({
          playerName: s.playerName,
          totalPoints: s.totalPoints,
          totalLightYears: s.totalLightYears,
        })),
        summary: `Round ${params.roundNumber} revealed in room ${params.roomCode} (${params.category})`,
      },
    });

    this.emit(rows);
  }

  public recordMatchFinished(params: {
    roomInstanceId: string;
    roomCode: string;
    standings: Array<{ playerId: string; playerName: string; totalPoints: number; totalLightYears: number }>;
  }): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const meta = this.activeRoomMeta.get(params.roomInstanceId);
    let matchNumber = 1;
    let durationSec = 0;

    if (meta) {
      meta.matchesPlayed += 1;
      matchNumber = meta.currentMatchNumber || meta.matchesPlayed;
      if (meta.currentMatchStartedAtMs !== null) {
        durationSec = Math.max(0, Math.round((nowMs - meta.currentMatchStartedAtMs) / 1000));
        meta.currentMatchStartedAtMs = null;
      }
    }

    const winner = params.standings[0];
    const ranking = params.standings
      .map((s) => `${s.playerName} (${s.totalLightYears} LY / ${s.totalPoints} pts)`)
      .join(', ');

    this.emit([
      {
        timestamp: nowIso,
        player_id: winner?.playerId ?? null,
        player_name: winner?.playerName ?? null,
        room_id: params.roomCode,
        event_type: 'game_finished',
        event_data: {
          mode: 'multiplayer',
          roomInstanceId: params.roomInstanceId,
          matchNumber,
          durationSeconds: durationSec,
          durationFormatted: formatDuration(durationSec),
          standings: params.standings,
          summary: `Match #${matchNumber} finished in room ${params.roomCode}: ${ranking}`,
        },
      },
    ]);
  }

  public recordPlayerLeftRoom(params: {
    roomInstanceId: string;
    roomCode: string;
    playerId: string;
    playerName: string;
    finalPoints: number;
    finalLightYears: number;
    roomClosed: boolean;
    reason?: 'leave_room' | 'disconnect' | 'switched_room' | 'shutdown';
  }): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cleanName = cleanPlayerName(params.playerName) || 'Explorer';
    const meta = this.activeRoomMeta.get(params.roomInstanceId);
    const part = meta?.participants.get(params.playerId);
    const timeInRoomSec = part ? Math.max(0, Math.round((nowMs - part.joinedAtMs) / 1000)) : 0;

    if (meta && part) {
      meta.participants.delete(params.playerId);
    }

    const rows: ActivityLogRow[] = [
      {
        timestamp: nowIso,
        player_id: params.playerId,
        player_name: cleanName,
        room_id: params.roomCode,
        event_type: 'player_left',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          role: part?.role ?? 'guest',
          timeInRoomSeconds: timeInRoomSec,
          timeInRoomFormatted: formatDuration(timeInRoomSec),
          finalPoints: params.finalPoints,
          finalLightYears: params.finalLightYears,
          reason: params.reason ?? 'leave_room',
          summary: `${cleanName} left room ${params.roomCode} after ${formatDuration(timeInRoomSec)}`,
        },
      },
    ];

    // Flush any pending unsaved HTTP play time or fallback room duration
    const key = normalizePlayerKey(cleanName);
    const pending = this.pendingTimeSeconds.get(key);
    if (pending && pending.seconds > 0) {
      const toFlush = pending.seconds;
      pending.seconds = 0;
      rows.push({
        timestamp: nowIso,
        player_id: params.playerId,
        player_name: cleanName,
        room_id: params.roomCode,
        event_type: 'play_time_recorded',
        event_data: {
          deltaSeconds: toFlush,
          view: 'multiplayer',
          summary: `${cleanName} logged ${formatDuration(toFlush)} play time`,
        },
      });
    } else if (part && timeInRoomSec > 0) {
      const lastPing = this.lastHttpPingMs.get(key);
      if (!lastPing || lastPing < part.joinedAtMs) {
        rows.push({
          timestamp: nowIso,
          player_id: params.playerId,
          player_name: cleanName,
          room_id: params.roomCode,
          event_type: 'play_time_recorded',
          event_data: {
            deltaSeconds: timeInRoomSec,
            view: 'multiplayer_room',
            summary: `${cleanName} spent ${formatDuration(timeInRoomSec)} in room ${params.roomCode}`,
          },
        });
      }
    }

    if (params.roomClosed) {
      const roomDurSec = meta ? Math.max(0, Math.round((nowMs - meta.createdAtMs) / 1000)) : 0;
      rows.push({
        timestamp: nowIso,
        player_id: params.playerId,
        player_name: cleanName,
        room_id: params.roomCode,
        event_type: 'room_deleted',
        event_data: {
          roomInstanceId: params.roomInstanceId,
          roomName: meta?.roomName ?? params.roomCode,
          durationSeconds: roomDurSec,
          durationFormatted: formatDuration(roomDurSec),
          matchesPlayed: meta?.matchesPlayed ?? 0,
          coPlayers: meta?.coPlayers ?? [cleanName],
          summary: `Room ${params.roomCode} ("${meta?.roomName ?? params.roomCode}") deleted after ${formatDuration(roomDurSec)}`,
        },
      });
      this.activeRoomMeta.delete(params.roomInstanceId);
    }

    this.emit(rows);
  }

  public async closeActiveRoomsOnShutdown(): Promise<void> {
    for (const [instanceId, meta] of Array.from(this.activeRoomMeta.entries())) {
      const participants = Array.from(meta.participants.values());
      participants.forEach((p, idx) => {
        this.recordPlayerLeftRoom({
          roomInstanceId: instanceId,
          roomCode: meta.roomCode,
          playerId: p.playerId,
          playerName: p.playerName,
          finalPoints: 0,
          finalLightYears: 0,
          roomClosed: idx === participants.length - 1,
          reason: 'shutdown',
        });
      });
      if (participants.length === 0) {
        this.activeRoomMeta.delete(instanceId);
      }
    }
    await this.flush();
  }
}
