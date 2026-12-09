import type { DifficultyLevel, TriviaPrompt } from '../types/game';
import { PROMPTS_PER_MISSION } from './matcher';

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMissionNumber(dateKey: string): number {
  const epoch = new Date('2026-01-01T00:00:00Z').getTime();
  const current = new Date(`${dateKey}T00:00:00Z`).getTime();
  const diffDays = Math.floor((current - epoch) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays + 1);
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickDiversePrompts(pool: TriviaPrompt[], count: number): TriviaPrompt[] {
  const selected: TriviaPrompt[] = [];
  const usedCategories = new Set<string>();

  for (const prompt of pool) {
    if (selected.length >= count) break;
    if (!usedCategories.has(prompt.category)) {
      selected.push(prompt);
      usedCategories.add(prompt.category);
    }
  }

  if (selected.length < count) {
    const selectedIds = new Set(selected.map((p) => p.id));
    for (const prompt of pool) {
      if (selected.length >= count) break;
      if (!selectedIds.has(prompt.id)) {
        selected.push(prompt);
        selectedIds.add(prompt.id);
      }
    }
  }

  return selected;
}

export function filterByDifficulty(
  bank: TriviaPrompt[],
  difficulty: DifficultyLevel,
): TriviaPrompt[] {
  const matching = bank.filter((p) => p.difficulty === difficulty);
  return matching.length >= PROMPTS_PER_MISSION ? matching : bank;
}

export function selectDailyPrompts(
  bank: TriviaPrompt[],
  dateKey: string,
  difficulty: DifficultyLevel = 'medium',
  count: number = PROMPTS_PER_MISSION,
): TriviaPrompt[] {
  const rng = mulberry32(hashString(`parsec-daily-${dateKey}-${difficulty}`));
  const pool = [...filterByDifficulty(bank, difficulty)];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pickDiversePrompts(pool, count);
}

export function selectUnlimitedPrompts(
  bank: TriviaPrompt[],
  difficulty: DifficultyLevel = 'medium',
  excludeIds: Set<string> = new Set(),
  count: number = PROMPTS_PER_MISSION,
): TriviaPrompt[] {
  const scoped = filterByDifficulty(bank, difficulty);
  const fresh = scoped.filter((p) => !excludeIds.has(p.id));
  const source = fresh.length >= count ? [...fresh] : [...scoped];

  for (let i = source.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [source[i], source[j]] = [source[j], source[i]];
  }

  return pickDiversePrompts(source, count);
}

export function pickNextEndlessPrompt(
  bank: TriviaPrompt[],
  difficulty: DifficultyLevel,
  askedIds: Set<string>,
): TriviaPrompt {
  const scopedFresh = filterByDifficulty(bank, difficulty).filter((p) => !askedIds.has(p.id));
  if (scopedFresh.length > 0) {
    return scopedFresh[Math.floor(Math.random() * scopedFresh.length)];
  }
  const anyFresh = bank.filter((p) => !askedIds.has(p.id));
  if (anyFresh.length > 0) {
    return anyFresh[Math.floor(Math.random() * anyFresh.length)];
  }
  return bank[Math.floor(Math.random() * bank.length)];
}
