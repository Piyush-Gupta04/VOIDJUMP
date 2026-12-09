import type { DifficultyLevel, DifficultyMeta, RarityTier, TieredAnswer, TierMeta, TriviaPrompt } from '../types/game';

export const ROUND_DURATION_SECONDS = 25;
export const PROMPTS_PER_MISSION = 7;
export const LIGHT_YEARS_PER_POINT = 10;
export const MAX_POINTS_PER_ROUND = 100;
export const MAX_MISSION_POINTS = PROMPTS_PER_MISSION * MAX_POINTS_PER_ROUND;
export const MAX_MISSION_LIGHT_YEARS = MAX_MISSION_POINTS * LIGHT_YEARS_PER_POINT;

export const DIFFICULTY_META: Record<DifficultyLevel, DifficultyMeta> = {
  easy: {
    level: 'easy',
    label: 'Easy',
    tagline: 'Broad & approachable',
    description: 'Everyday categories like animals, countries, foods, and classic pop culture.',
    color: '#34D399',
    badgeBg: 'rgba(52, 211, 153, 0.14)',
  },
  medium: {
    level: 'medium',
    label: 'Medium',
    tagline: 'Classic Krillion mix',
    description: 'Balanced general knowledge, geography twists, history, science, and lore.',
    color: '#8AEBFF',
    badgeBg: 'rgba(138, 235, 255, 0.14)',
  },
  hard: {
    level: 'hard',
    label: 'Hard',
    tagline: 'Deep-cut trivia',
    description: 'Specific constraints, eerie facts, scientific extremes, and niche world history.',
    color: '#FFB95F',
    badgeBg: 'rgba(255, 185, 95, 0.14)',
  },
  abyss: {
    level: 'abyss',
    label: 'Abyss',
    tagline: 'Unforgiving depths',
    description: 'Creepy mysteries, deep-sea trenches, rare phenomena, and ultra-obscure facts.',
    color: '#FF5DF0',
    badgeBg: 'rgba(255, 93, 240, 0.14)',
  },
};

export const TIER_META: Record<RarityTier, TierMeta> = {
  singularity: {
    tier: 'singularity',
    label: 'Singularity',
    subtitle: 'One in a Parsec — ultra-obscure gem',
    points: 100,
    lightYears: 1000,
    color: '#FF5DF0',
    glow: 'rgba(255, 93, 240, 0.35)',
    badgeBg: 'rgba(255, 93, 240, 0.14)',
    emoji: '🟣',
  },
  pulsar: {
    tier: 'pulsar',
    label: 'Pulsar',
    subtitle: 'Deep cut — rare cosmic pull',
    points: 85,
    lightYears: 850,
    color: '#8AEBFF',
    glow: 'rgba(138, 235, 255, 0.3)',
    badgeBg: 'rgba(138, 235, 255, 0.14)',
    emoji: '🔵',
  },
  nebula: {
    tier: 'nebula',
    label: 'Nebula',
    subtitle: 'Uncommon — sharp recall',
    points: 60,
    lightYears: 600,
    color: '#34D399',
    glow: 'rgba(52, 211, 153, 0.28)',
    badgeBg: 'rgba(52, 211, 153, 0.14)',
    emoji: '🟢',
  },
  lunar: {
    tier: 'lunar',
    label: 'Lunar',
    subtitle: 'Solid — well-known answer',
    points: 30,
    lightYears: 300,
    color: '#FFB95F',
    glow: 'rgba(255, 185, 95, 0.25)',
    badgeBg: 'rgba(255, 185, 95, 0.14)',
    emoji: '🟡',
  },
  orbit: {
    tier: 'orbit',
    label: 'Orbit',
    subtitle: 'Common — everyone thought of this',
    points: 10,
    lightYears: 100,
    color: '#FFD6A3',
    glow: 'rgba(255, 214, 163, 0.22)',
    badgeBg: 'rgba(255, 214, 163, 0.12)',
    emoji: '🟠',
  },
  misfire: {
    tier: 'misfire',
    label: 'Misfire',
    subtitle: 'Lost in orbit — no valid match',
    points: 0,
    lightYears: 0,
    color: '#FFB4AB',
    glow: 'rgba(255, 180, 171, 0.2)',
    badgeBg: 'rgba(147, 0, 10, 0.32)',
    emoji: '⚫',
  },
};

export interface CosmicZone {
  name: string;
  minLy: number;
  description: string;
}

export const COSMIC_ZONES: CosmicZone[] = [
  { name: 'Low Earth Orbit', minLy: 0, description: 'Just cleared the atmosphere' },
  { name: 'Orion Spur', minLy: 700, description: 'Cruising past neighboring stars' },
  { name: 'Pleiades Drift', minLy: 1800, description: 'Threading through blue starlight' },
  { name: 'Veil Nebula', minLy: 3200, description: 'Deep inside ionized shockwaves' },
  { name: 'Carina Frontier', minLy: 4600, description: 'Uncharted galactic dust pillars' },
  { name: 'Crab Nebula Core', minLy: 5900, description: 'Riding pulsar shockfronts' },
  { name: 'Beyond the Horizon', minLy: 6700, description: 'Legend of the deep cosmos' },
];

export function getCosmicZone(lightYears: number): CosmicZone {
  let current = COSMIC_ZONES[0];
  for (const zone of COSMIC_ZONES) {
    if (lightYears >= zone.minLy) {
      current = zone;
    }
  }
  return current;
}

export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\+\+/g, ' plusplus ')
    .replace(/#/g, ' sharp ')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripLeadingArticles(normalized: string): string {
  return normalized.replace(/^(the|a|an)\s+/i, '').trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[b.length];
}

export interface MatchEvaluation {
  matched: TieredAnswer | null;
  tier: RarityTier;
  points: number;
  lightYears: number;
  fuzzyMatched: boolean;
}

export function evaluateAnswer(prompt: TriviaPrompt, rawInput: string): MatchEvaluation {
  const normRaw = normalizeText(rawInput);
  if (!normRaw) {
    return { matched: null, tier: 'misfire', points: 0, lightYears: 0, fuzzyMatched: false };
  }
  const normStripped = stripLeadingArticles(normRaw);

  // Exact normalized match across canonical names and aliases (does not auto-correct spelling)
  for (const candidate of prompt.answers) {
    const variants = [candidate.canonical, ...(candidate.aliases ?? [])];
    for (const variant of variants) {
      const normVariant = normalizeText(variant);
      const normVariantStripped = stripLeadingArticles(normVariant);
      if (
        normRaw === normVariant ||
        (normStripped.length > 0 && normStripped === normVariantStripped)
      ) {
        const meta = TIER_META[candidate.tier];
        return {
          matched: candidate,
          tier: candidate.tier,
          points: meta.points,
          lightYears: meta.lightYears,
          fuzzyMatched: false,
        };
      }
    }
  }

  return { matched: null, tier: 'misfire', points: 0, lightYears: 0, fuzzyMatched: false };
}

export interface SpellingSuggestion {
  input: string;
  suggestion: string;
  tier: Exclude<RarityTier, 'misfire'>;
}

export function findSpellingSuggestion(
  prompt: TriviaPrompt,
  rawInput: string,
): SpellingSuggestion | null {
  const normRaw = stripLeadingArticles(normalizeText(rawInput));
  if (normRaw.length < 2) return null;

  let best: { canonical: string; tier: Exclude<RarityTier, 'misfire'>; score: number } | null = null;

  for (const candidate of prompt.answers) {
    const variants = [candidate.canonical, ...(candidate.aliases ?? [])];
    for (const variant of variants) {
      const normVar = stripLeadingArticles(normalizeText(variant));
      if (!normVar) continue;

      const maxLen = Math.max(normRaw.length, normVar.length);
      const dist = levenshteinDistance(normRaw, normVar);
      const maxAllowed = normVar.length <= 4 ? 2 : normVar.length <= 8 ? 3 : 4;
      const prefixMatch =
        normRaw.length >= 3 &&
        (normVar.startsWith(normRaw.slice(0, 3)) || normRaw.startsWith(normVar.slice(0, 3)));

      if (dist <= maxAllowed || (prefixMatch && dist <= maxAllowed + 1)) {
        // Lower score = closer match; prefer higher similarity ratio
        const ratio = dist / maxLen;
        if (ratio <= 0.6) {
          const score = dist - (prefixMatch ? 0.35 : 0);
          if (!best || score < best.score) {
            best = { canonical: candidate.canonical, tier: candidate.tier, score };
          }
        }
      }
    }
  }

  return best
    ? { input: rawInput.trim(), suggestion: best.canonical, tier: best.tier }
    : null;
}

export function pickShowcaseAnswers(prompt: TriviaPrompt): {
  tier: Exclude<RarityTier, 'misfire'>;
  canonical: string;
}[] {
  const order: Exclude<RarityTier, 'misfire'>[] = [
    'orbit',
    'lunar',
    'nebula',
    'pulsar',
    'singularity',
  ];
  const picks: { tier: Exclude<RarityTier, 'misfire'>; canonical: string }[] = [];
  for (const tier of order) {
    const found = prompt.answers.find((a) => a.tier === tier);
    if (found) {
      picks.push({ tier, canonical: found.canonical });
    }
  }
  return picks;
}
