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

export function appendRecentPromptHistory(
  history: string[],
  newlyAskedIds: string[],
  maxSize = 240,
): string[] {
  const incomingSet = new Set(newlyAskedIds);
  const retained = history.filter((id) => !incomingSet.has(id));
  const combined = [...retained, ...newlyAskedIds];
  return combined.length > maxSize ? combined.slice(-maxSize) : combined;
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function selectUnlimitedPrompts(
  bank: TriviaPrompt[],
  difficulty: DifficultyLevel = 'medium',
  excludeIds: Set<string> | string[] = new Set(),
  count: number = PROMPTS_PER_MISSION,
): TriviaPrompt[] {
  const historyOrder = Array.isArray(excludeIds) ? excludeIds : Array.from(excludeIds);
  const excludeSet = new Set(historyOrder);
  const scoped = filterByDifficulty(bank, difficulty);

  const unseen = shuffleInPlace(scoped.filter((p) => !excludeSet.has(p.id)));
  const selected = pickDiversePrompts(unseen, count);

  if (selected.length < count) {
    const selectedIds = new Set(selected.map((p) => p.id));
    const historyIndex = new Map<string, number>();
    historyOrder.forEach((id, idx) => historyIndex.set(id, idx));

    // Fill remaining slots with least-recently-seen prompts from the same difficulty
    const seenLeastRecent = scoped
      .filter((p) => !selectedIds.has(p.id))
      .sort((a, b) => (historyIndex.get(a.id) ?? -1) - (historyIndex.get(b.id) ?? -1));

    for (const candidate of seenLeastRecent) {
      if (selected.length >= count) break;
      selected.push(candidate);
      selectedIds.add(candidate.id);
    }
  }

  return shuffleInPlace(selected);
}

export function pickNextEndlessPrompt(
  bank: TriviaPrompt[],
  difficulty: DifficultyLevel,
  askedIds: Set<string> | string[],
): TriviaPrompt {
  const historyOrder = Array.isArray(askedIds) ? askedIds : Array.from(askedIds);
  const askedSet = new Set(historyOrder);
  const scoped = filterByDifficulty(bank, difficulty);
  const scopedFresh = scoped.filter((p) => !askedSet.has(p.id));
  if (scopedFresh.length > 0) {
    return scopedFresh[Math.floor(Math.random() * scopedFresh.length)];
  }

  // Fallback to least-recently-asked within the same difficulty (or bank)
  const historyIndex = new Map<string, number>();
  historyOrder.forEach((id, idx) => historyIndex.set(id, idx));
  const pool = scoped.length > 0 ? [...scoped] : [...bank];
  pool.sort((a, b) => (historyIndex.get(a.id) ?? -1) - (historyIndex.get(b.id) ?? -1));
  const oldestSlice = pool.slice(0, Math.min(3, pool.length));
  return oldestSlice[Math.floor(Math.random() * oldestSlice.length)];
}
