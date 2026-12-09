import type { DifficultyLevel, GameMode, RoundResult } from '../types/game';

export type ClientRunEndReason =
  | 'completed'
  | 'ship_destroyed'
  | 'quit_to_menu'
  | 'restarted'
  | 'page_closed';

function postActivity(payload: Record<string, unknown>, useBeacon = false): void {
  try {
    const body = JSON.stringify(payload);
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
