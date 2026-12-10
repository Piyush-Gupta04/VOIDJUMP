import { describe, expect, it } from 'vitest';
import { DISCOVERY_TIMELINE } from '../../data/discoveries';
import { PROMPT_BANK } from '../../data/prompts';
import {
  appendRecentPromptHistory,
  pickNextEndlessPrompt,
  selectDailyPrompts,
  selectUnlimitedPrompts,
} from '../daily';
import {
  evaluateAnswer,
  findSpellingSuggestion,
  getCosmicZone,
  MAX_MISSION_LIGHT_YEARS,
  PROMPTS_PER_MISSION,
} from '../matcher';
import type { DifficultyLevel } from '../../types/game';

describe('PARSEC prompt bank integrity', () => {
  it('has unique prompt IDs and at least 30 prompts per difficulty level', () => {
    expect(PROMPT_BANK.length).toBeGreaterThanOrEqual(120);
    const ids = new Set(PROMPT_BANK.map((p) => p.id));
    expect(ids.size).toBe(PROMPT_BANK.length);

    const levels: DifficultyLevel[] = ['easy', 'medium', 'hard', 'abyss'];
    for (const lvl of levels) {
      const count = PROMPT_BANK.filter((p) => p.difficulty === lvl).length;
      expect(count, `difficulty ${lvl} count`).toBeGreaterThanOrEqual(30);
    }
  });

  it('covers diverse topics beyond space', () => {
    const categories = new Set(PROMPT_BANK.map((p) => p.category));
    expect(categories.has('General Knowledge')).toBe(true);
    expect(categories.has('Scary & Weird')).toBe(true);
    expect(categories.has('Deep Sea')).toBe(true);
    expect(categories.has('Animals')).toBe(true);
    expect(categories.has('Countries')).toBe(true);
    expect(categories.has('Food & Drink')).toBe(true);
  });

  it('gives every prompt answers spanning from common to singularity', () => {
    for (const prompt of PROMPT_BANK) {
      const tiers = new Set(prompt.answers.map((a) => a.tier));
      expect(tiers.has('singularity'), `${prompt.id} missing singularity`).toBe(true);
      expect(
        tiers.has('orbit') || tiers.has('lunar'),
        `${prompt.id} missing common tier`,
      ).toBe(true);
    }
  });
});

describe('evaluateAnswer', () => {
  const deepSeaPrompt = PROMPT_BANK.find((p) => p.id === 'abyss-deepsea-creatures')!;
  const scaryPlantsPrompt = PROMPT_BANK.find((p) => p.id === 'hard-scary-plants')!;
  const langPrompt = PROMPT_BANK.find((p) => p.id === 'hard-tech-languages')!;
  const europePrompt = PROMPT_BANK.find((p) => p.id === 'easy-countries-europe')!;

  it('scores obscure deep-sea and scary-plant answers higher than common ones', () => {
    const common = evaluateAnswer(deepSeaPrompt, 'Anglerfish');
    const rare = evaluateAnswer(deepSeaPrompt, 'Bigfin Squid');

    expect(common.tier).toBe('orbit');
    expect(common.lightYears).toBe(100);

    expect(rare.tier).toBe('singularity');
    expect(rare.lightYears).toBe(1000);

    const plant = evaluateAnswer(scaryPlantsPrompt, 'Manchineel');
    expect(plant.tier).toBe('singularity');
  });

  it('does not auto-accept typos and suggests correct spelling instead', () => {
    const res = evaluateAnswer(europePrompt, 'Switzerlnd');
    expect(res.matched).toBeNull();
    expect(res.tier).toBe('misfire');

    const suggestion = findSpellingSuggestion(europePrompt, 'Switzerlnd');
    expect(suggestion?.suggestion).toBe('Switzerland');
  });

  it('distinguishes C, C++, and C# accurately', () => {
    expect(evaluateAnswer(langPrompt, 'C').matched?.canonical).toBe('C');
    expect(evaluateAnswer(langPrompt, 'C++').matched?.canonical).toBe('C++');
    expect(evaluateAnswer(langPrompt, 'C#').matched?.canonical).toBe('C#');
  });

  it('returns misfire for empty or invalid answers', () => {
    expect(evaluateAnswer(deepSeaPrompt, '').tier).toBe('misfire');
    expect(evaluateAnswer(deepSeaPrompt, '   ').points).toBe(0);
    expect(evaluateAnswer(deepSeaPrompt, 'Not A Creature').tier).toBe('misfire');
  });
});

describe('daily & unlimited difficulty selection + cosmic zones', () => {
  it('selects 7 deterministic prompts matching the requested difficulty', () => {
    const runA = selectDailyPrompts(PROMPT_BANK, '2026-12-07', 'abyss');
    const runB = selectDailyPrompts(PROMPT_BANK, '2026-12-07', 'abyss');
    const easyRun = selectDailyPrompts(PROMPT_BANK, '2026-12-07', 'easy');

    expect(runA).toHaveLength(PROMPTS_PER_MISSION);
    expect(runA.every((p) => p.difficulty === 'abyss')).toBe(true);
    expect(runA.map((p) => p.id)).toEqual(runB.map((p) => p.id));
    expect(easyRun.every((p) => p.difficulty === 'easy')).toBe(true);
  });

  it('selects unlimited prompts strictly from the chosen difficulty without repeating across rematches', () => {
    let history: string[] = [];
    const seenAcrossMatches = new Set<string>();

    // 4 full 7-question matches = 28 questions out of 30+ in the difficulty: zero repeats
    for (let m = 0; m < 4; m += 1) {
      const picked = selectUnlimitedPrompts(PROMPT_BANK, 'hard', history);
      expect(picked).toHaveLength(PROMPTS_PER_MISSION);
      expect(picked.every((p) => p.difficulty === 'hard')).toBe(true);
      for (const p of picked) {
        expect(seenAcrossMatches.has(p.id), `duplicate prompt across match ${m + 1}: ${p.id}`).toBe(false);
        seenAcrossMatches.add(p.id);
      }
      history = appendRecentPromptHistory(
        history,
        picked.map((p) => p.id),
      );
    }

    // 5th match still uses remaining unseen prompts first before touching oldest seen
    const match5 = selectUnlimitedPrompts(PROMPT_BANK, 'hard', history);
    expect(match5).toHaveLength(PROMPTS_PER_MISSION);
    const newInMatch5 = match5.filter((p) => !seenAcrossMatches.has(p.id));
    expect(newInMatch5.length).toBeGreaterThanOrEqual(2);
  });

  it('maps light-years to cosmic zones up to 7,000 ly', () => {
    expect(getCosmicZone(0).name).toBe('Low Earth Orbit');
    expect(getCosmicZone(MAX_MISSION_LIGHT_YEARS).name).toBe('Beyond the Horizon');
  });

  it('suggests close spellings like lian -> Lion', () => {
    const mammalsPrompt = PROMPT_BANK.find((p) => p.id === 'easy-animals-mammals')!;
    const suggestion = findSpellingSuggestion(mammalsPrompt, 'lian');
    expect(suggestion?.suggestion).toBe('Lion');
  });

  it('picks fresh endless prompts and unlocks discovery log facts up to highest distance', () => {
    const asked = new Set<string>(PROMPT_BANK.filter((p) => p.difficulty === 'easy').slice(0, 10).map((p) => p.id));
    const next = pickNextEndlessPrompt(PROMPT_BANK, 'easy', asked);
    expect(asked.has(next.id)).toBe(false);

    const unlockedAt2250 = DISCOVERY_TIMELINE.filter((d) => d.distanceLy <= 2250);
    const cats = new Set(unlockedAt2250.map((d) => d.category));
    expect(cats.has('IMPORTANT FACT')).toBe(true);
    expect(cats.has('SCARY FACT')).toBe(true);
    expect(cats.has('KNOWLEDGE')).toBe(true);
  });
});
