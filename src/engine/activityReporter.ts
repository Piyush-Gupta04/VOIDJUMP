import type { DifficultyLevel, GameMode, RoundResult } from '../types/game';
import { loadOrCreatePlayerId } from './storage';

export type ClientRunEndReason =
  | 'completed'
  | 'ship_destroyed'
  | 'quit_to_menu'
  | 'restarted'
  | 'page_closed';

function postActivity(payload: Record<string, unknown>, useBeacon = false): void {
  try {
    const withPlayerId = {
      playerId: loadOrCreatePlayerId(),
      ...payload,
    };
    const body = JSON.stringify(withPlayerId);
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/activity', blob);
      if (sent) return;
    }
    if (typeof fetch === 'function') {
      void fetch('/api/activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {
        // Silent failure if backend telemetry server is unavailable
      });
    }
  } catch {
    // Ignore telemetry reporting errors
  }
}

export function reportPlayerSeen(playerName: string): void {
  const clean = playerName.trim();
  if (!clean) return;
  postActivity({ type: 'player_seen', playerName: clean });
}

export function reportTimePing(
  playerName: string,
  deltaSeconds: number,
  view: string,
  useBeacon = false,
): void {
  const clean = playerName.trim();
  if (!clean || deltaSeconds <= 0) return;
  postActivity(
    {
      type: 'time_ping',
      playerName: clean,
      deltaSeconds: Math.round(deltaSeconds),
      view,
      forcePersist: useBeacon,
    },
    useBeacon,
  );
}

export function reportRunStarted(params: {
  runId: string;
  playerName: string;
  mode: GameMode;
  difficulty: DifficultyLevel;
  startedAt: string;
}): void {
  const clean = params.playerName.trim();
  if (!clean) return;
  postActivity({
    type: 'run_started',
    runId: params.runId,
    playerName: clean,
    mode: params.mode,
    difficulty: params.difficulty,
    startedAt: params.startedAt,
  });
}

export function reportScoreUpdated(params: {
  runId: string;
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
  const clean = params.playerName.trim();
  if (!clean) return;
  postActivity({
    type: 'score_updated',
    runId: params.runId,
    playerName: clean,
    mode: params.mode,
    roundNumber: params.roundNumber,
    promptId: params.promptId,
    category: params.category,
    question: params.question,
    userInput: params.userInput,
    matchedCanonical: params.matchedCanonical,
    tier: params.tier,
    pointsDelta: params.pointsDelta,
    lightYearsDelta: params.lightYearsDelta,
    totalPoints: params.totalPoints,
    totalLightYears: params.totalLightYears,
  });
}

export function reportAnswerRejected(params: {
  runId: string;
  playerName: string;
  mode: GameMode;
  promptId: string;
  rejectedInput: string;
  suggestion: string | null;
}): void {
  const clean = params.playerName.trim();
  if (!clean) return;
  postActivity({
    type: 'answer_rejected',
    runId: params.runId,
    playerName: clean,
    mode: params.mode,
    promptId: params.promptId,
    rejectedInput: params.rejectedInput,
    suggestion: params.suggestion,
  });
}

export function reportRunFinished(
  params: {
    runId: string;
    playerName: string;
    mode: GameMode;
    difficulty: DifficultyLevel;
    startedAt: string;
    durationSeconds: number;
    endReason: ClientRunEndReason;
    results: RoundResult[];
  },
  useBeacon = false,
): void {
  const clean = params.playerName.trim();
  if (!clean) return;

  // Omit showcaseAnswers so sendBeacon stays compact even for long endless runs
  const compactResults = params.results.map(({ showcaseAnswers: _ignored, ...rest }) => ({
    ...rest,
    showcaseAnswers: [],
  }));

  postActivity(
    {
      type: 'run_finished',
      runId: params.runId,
      playerName: clean,
      mode: params.mode,
      difficulty: params.difficulty,
      startedAt: params.startedAt,
      endedAt: new Date().toISOString(),
      durationSeconds: Math.max(0, Math.round(params.durationSeconds)),
      endReason: params.endReason,
      results: compactResults,
    },
    useBeacon,
  );
}
