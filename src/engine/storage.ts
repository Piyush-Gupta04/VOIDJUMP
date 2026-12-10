import type { DifficultyLevel, MissionRecord, PlayerStats } from '../types/game';
import { DIFFICULTY_META, getCosmicZone, MAX_MISSION_LIGHT_YEARS, TIER_META } from './matcher';
import { getLocalDateKey, getMissionNumber } from './daily';

const STATS_KEY = 'parsec.stats.v1';
const DAILY_PREFIX = 'parsec.daily.';
const SOUND_KEY = 'parsec.sound.v1';
const NICKNAME_KEY = 'parsec.nickname.v1';
const NICKNAME_COOKIE = 'parsec_player_name';
const RECENT_PROMPTS_KEY = 'parsec.recentPrompts.v1';
const PLAYER_ID_KEY = 'parsec.playerId.v1';

export function loadOrCreatePlayerId(): string {
  try {
    const existing = localStorage.getItem(PLAYER_ID_KEY);
    if (existing && existing.trim()) return existing.trim();
    const created = `u_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(PLAYER_ID_KEY, created);
    return created;
  } catch {
    return `u_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function loadRecentPromptOrder(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_PROMPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveRecentPromptOrder(ids: string[]): void {
  try {
    localStorage.setItem(RECENT_PROMPTS_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    // Ignore storage quota errors
  }
}

export const DEFAULT_STATS: PlayerStats = {
  dailyPlayed: 0,
  currentStreak: 0,
  bestStreak: 0,
  lastDailyDate: null,
  bestScore: 0,
  totalLightYearsAllTime: 0,
  singularityCount: 0,
  unlimitedPlayed: 0,
};

export function loadStats(): PlayerStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    return { ...DEFAULT_STATS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function saveStats(stats: PlayerStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDailyRecord(
  dateKey: string,
  difficulty: DifficultyLevel = 'medium',
): MissionRecord | null {
  try {
    const raw = localStorage.getItem(`${DAILY_PREFIX}${dateKey}.${difficulty}`);
    if (!raw) return null;
    return JSON.parse(raw) as MissionRecord;
  } catch {
    return null;
  }
}

export function saveDailyRecord(record: MissionRecord): void {
  try {
    localStorage.setItem(
      `${DAILY_PREFIX}${record.dateKey}.${record.difficulty}`,
      JSON.stringify(record),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

export function recordCompletedMission(record: MissionRecord): PlayerStats {
  const stats = loadStats();
  const singularities = record.results.filter((r) => r.tier === 'singularity').length;

  stats.totalLightYearsAllTime += record.totalLightYears;
  stats.singularityCount += singularities;
  if (record.totalLightYears > stats.bestScore) {
    stats.bestScore = record.totalLightYears;
  }

  if (record.mode === 'daily') {
    if (stats.lastDailyDate !== record.dateKey) {
      stats.dailyPlayed += 1;
      const yesterday = getPreviousDateKey(record.dateKey);
      stats.currentStreak = stats.lastDailyDate === yesterday ? stats.currentStreak + 1 : 1;
      stats.bestStreak = Math.max(stats.bestStreak, stats.currentStreak);
      stats.lastDailyDate = record.dateKey;
    }
    saveDailyRecord(record);
  } else {
    stats.unlimitedPlayed += 1;
  }

  saveStats(stats);
  return stats;
}

export function loadSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, String(enabled));
  } catch {
    // Ignore
  }
}

function readCookie(name: string): string {
  if (typeof document === 'undefined' || !document.cookie) return '';
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return '';
      }
    }
  }
  return '';
}

export function loadNickname(): string {
  try {
    const fromStorage = localStorage.getItem(NICKNAME_KEY) || '';
    if (fromStorage.trim()) return fromStorage.trim();
  } catch {
    // Ignore storage access errors
  }
  return readCookie(NICKNAME_COOKIE).trim();
}

export function saveNickname(name: string): void {
  const clean = name.trim().slice(0, 20);
  try {
    if (clean) {
      localStorage.setItem(NICKNAME_KEY, clean);
    } else {
      localStorage.removeItem(NICKNAME_KEY);
    }
  } catch {
    // Ignore
  }
  try {
    if (typeof document !== 'undefined') {
      if (clean) {
        document.cookie = `${NICKNAME_COOKIE}=${encodeURIComponent(clean)}; path=/; max-age=31536000; SameSite=Lax`;
      } else {
        document.cookie = `${NICKNAME_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
      }
    }
  } catch {
    // Ignore cookie errors
  }
}

export function buildShareText(record: MissionRecord): string {
  const missionNum = getMissionNumber(record.dateKey);
  const zone = getCosmicZone(record.totalLightYears);
  const diffLabel = DIFFICULTY_META[record.difficulty].label;
  const header =
    record.mode === 'daily'
      ? `VOIDJUMP.IO #${missionNum} (${diffLabel}) 🚀`
      : `VOIDJUMP.IO Endless (${diffLabel}) 🚀`;
  const grid = record.results.map((r) => TIER_META[r.tier].emoji).join('');
  const distLine =
    record.mode === 'daily'
      ? `${record.totalLightYears.toLocaleString()} / ${MAX_MISSION_LIGHT_YEARS.toLocaleString()} ly`
      : `${record.totalLightYears.toLocaleString()} ly across ${record.results.length} prompts`;
  return [
    `${header} — ${distLine}`,
    `Zone: ${zone.name}`,
    grid,
  ].join('\n');
}
