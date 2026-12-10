import { useCallback, useEffect, useRef, useState } from 'react';
import { PROMPT_BANK } from '../data/prompts';
import { pickNextEndlessPrompt } from '../engine/daily';
import {
  DIFFICULTY_META,
  evaluateAnswer,
  findSpellingSuggestion,
  MAX_MISSION_LIGHT_YEARS,
  pickShowcaseAnswers,
  ROUND_DURATION_SECONDS,
  type SpellingSuggestion,
  TIER_META,
} from '../engine/matcher';
import {
  reportAnswerRejected,
  reportRunFinished,
  reportScoreUpdated,
  type ClientRunEndReason,
} from '../engine/activityReporter';
import { soundEngine } from '../engine/sound';
import type { DifficultyLevel, GameMode, RoundResult, TriviaPrompt } from '../types/game';
import { PauseMenuModal } from './Modals';
import { SpaceFlightOverlay, useAnimatedFlightTelemetry } from './SpaceFlightOverlay';
import { Spaceship2D } from './Spaceship2D';

interface ActiveRoundProps {
  runId: string;
  runStartedAt: string;
  mode: GameMode;
  difficulty: DifficultyLevel;
  callsign: string;
  prompts: TriviaPrompt[];
  soundOn: boolean;
  isExternalPause?: boolean;
  onToggleSound: () => void;
  onOpenMenu: () => void;
  onOpenDiscoveryLog: () => void;
  onRelaunch: () => void;
  onComplete: (results: RoundResult[]) => void;
}

export function ActiveRound({
  runId,
  runStartedAt,
  mode,
  difficulty,
  callsign,
  prompts,
  soundOn,
  isExternalPause = false,
  onToggleSound,
  onOpenMenu,
  onOpenDiscoveryLog,
  onRelaunch,
  onComplete,
}: ActiveRoundProps) {
  const isEndless = mode === 'unlimited';
  const [promptQueue, setPromptQueue] = useState<TriviaPrompt[]>(() =>
    isEndless ? [prompts[0]] : prompts,
  );
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [input, setInput] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [timeLeft, setTimeLeft] = useState(ROUND_DURATION_SECONDS);
  const [revealed, setRevealed] = useState<RoundResult | null>(null);
  const [rejectionMessage, setRejectionMessage] = useState<string | null>(null);
  const [spellingSuggestion, setSpellingSuggestion] = useState<SpellingSuggestion | null>(null);
  const [rejectedAttempts, setRejectedAttempts] = useState<string[]>([]);
  const [shakeCount, setShakeCount] = useState(0);
  const [pauseOpen, setPauseOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const pausedAtRef = useRef<number | null>(null);
  const lastWholeSecondRef = useRef<number>(ROUND_DURATION_SECONDS);
  const lockedRef = useRef<boolean>(false);
  const latestInputRef = useRef<string>('');
  const runStartMsRef = useRef<number>(Date.parse(runStartedAt) || Date.now());
  const runReportedRef = useRef<boolean>(false);
  const latestResultsRef = useRef<RoundResult[]>([]);
  const latestRevealedRef = useRef<RoundResult | null>(null);
  const askedIdsRef = useRef<Set<string>>(new Set(isEndless ? [prompts[0].id] : prompts.map((p) => p.id)));

  latestInputRef.current = input;
  latestResultsRef.current = results;
  latestRevealedRef.current = revealed;

  const emitRunFinished = useCallback(
    (endReason: ClientRunEndReason, finalResults: RoundResult[], useBeacon = false) => {
      if (runReportedRef.current) return;
      runReportedRef.current = true;
      const durationSeconds = Math.max(0, Math.round((Date.now() - runStartMsRef.current) / 1000));
      reportRunFinished(
        {
          runId,
          playerName: callsign,
          mode,
          difficulty,
          startedAt: runStartedAt,
          durationSeconds,
          endReason,
          results: finalResults,
        },
        useBeacon,
      );
    },
    [runId, callsign, mode, difficulty, runStartedAt],
  );

  useEffect(() => {
    const handleUnload = () => {
      if (runReportedRef.current) return;
      const combined = latestRevealedRef.current
        ? [...latestResultsRef.current, latestRevealedRef.current]
        : latestResultsRef.current;
      emitRunFinished('page_closed', combined, true);
    };
    window.addEventListener('pagehide', handleUnload);
    return () => window.removeEventListener('pagehide', handleUnload);
  }, [emitRunFinished]);

  const currentPrompt = promptQueue[index];
  const targetPoints = results.reduce((acc, r) => acc + r.points, 0) + (revealed?.points ?? 0);
  const targetLy = results.reduce((acc, r) => acc + r.lightYears, 0) + (revealed?.lightYears ?? 0);
  const { displayLy, displayPoints, warping, lastGainLy } = useAnimatedFlightTelemetry(
    targetLy,
    targetPoints,
  );

  const isPaused = pauseOpen || isExternalPause;

  // Pause & resume timer cleanly
  useEffect(() => {
    if (revealed) return;
    if (isPaused) {
      if (pausedAtRef.current === null) {
        pausedAtRef.current = Date.now();
      }
    } else if (pausedAtRef.current !== null) {
      const pausedDuration = Date.now() - pausedAtRef.current;
      startTimeRef.current += pausedDuration;
      pausedAtRef.current = null;
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [isPaused, revealed]);

  const finalizeRound = useCallback(
    (rawAnswer: string, timedOut: boolean, allowRetryOnMiss = false) => {
      if (lockedRef.current || !currentPrompt) return;

      const trimmed = rawAnswer.trim();
      const evaluation = timedOut && !trimmed
        ? { matched: null, tier: 'misfire' as const, points: 0, lightYears: 0, fuzzyMatched: false }
        : evaluateAnswer(currentPrompt, rawAnswer);

      if (allowRetryOnMiss && !timedOut && trimmed && !evaluation.matched) {
        soundEngine.playTierReveal('misfire');
        const suggestion = findSpellingSuggestion(currentPrompt, trimmed);
        reportAnswerRejected({
          runId,
          playerName: callsign,
          mode,
          promptId: currentPrompt.id,
          rejectedInput: trimmed,
          suggestion: suggestion?.suggestion ?? null,
        });
        setSpellingSuggestion(suggestion);
        setRejectionMessage(`“${trimmed}” WASN'T RECOGNIZED — KEEP TRYING!`);
        setRejectedAttempts((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
        setShakeCount((c) => c + 1);
        setInput('');
        window.setTimeout(() => inputRef.current?.focus(), 10);
        return;
      }

      lockedRef.current = true;
      setSpellingSuggestion(null);
      soundEngine.playTierReveal(evaluation.tier);

      const elapsed = Math.min(
        ROUND_DURATION_SECONDS,
        Math.max(0, (Date.now() - startTimeRef.current) / 1000),
      );

      const priorPoints = latestResultsRef.current.reduce((sum, r) => sum + r.points, 0);
      const priorLy = latestResultsRef.current.reduce((sum, r) => sum + r.lightYears, 0);

      reportScoreUpdated({
        runId,
        playerName: callsign,
        mode,
        roundNumber: latestResultsRef.current.length + 1,
        promptId: currentPrompt.id,
        category: currentPrompt.category,
        question: currentPrompt.question,
        userInput: trimmed,
        matchedCanonical: evaluation.matched?.canonical ?? null,
        tier: evaluation.tier,
        pointsDelta: evaluation.points,
        lightYearsDelta: evaluation.lightYears,
        totalPoints: priorPoints + evaluation.points,
        totalLightYears: priorLy + evaluation.lightYears,
      });

      const roundResult: RoundResult = {
        promptId: currentPrompt.id,
        category: currentPrompt.category,
        question: currentPrompt.question,
        userInput: trimmed,
        matchedCanonical: evaluation.matched?.canonical ?? null,
        tier: evaluation.tier,
        points: evaluation.points,
        lightYears: evaluation.lightYears,
        timeUsedSeconds: Number(elapsed.toFixed(1)),
        timedOut,
        fuzzyMatched: evaluation.fuzzyMatched,
        fact: evaluation.matched?.fact,
        showcaseAnswers: pickShowcaseAnswers(currentPrompt),
      };

      setRevealed(roundResult);
    },
    [currentPrompt, runId, callsign, mode],
  );

  useEffect(() => {
    lockedRef.current = false;
    startTimeRef.current = Date.now();
    pausedAtRef.current = null;
    lastWholeSecondRef.current = ROUND_DURATION_SECONDS;
    setTimeLeft(ROUND_DURATION_SECONDS);
    setInput('');
    setShowHint(false);
    setRevealed(null);
    setRejectionMessage(null);
    setSpellingSuggestion(null);
    setRejectedAttempts([]);
    setShakeCount(0);

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    return () => window.clearTimeout(focusTimer);
  }, [index]);

  useEffect(() => {
    if (revealed || isPaused) return;

    const interval = window.setInterval(() => {
      const elapsed = (Date.now() - startTimeRef.current) / 1000;
      const remaining = Math.max(0, ROUND_DURATION_SECONDS - elapsed);
      setTimeLeft(remaining);

      const whole = Math.ceil(remaining);
      if (whole < lastWholeSecondRef.current && whole > 0 && whole <= 5) {
        lastWholeSecondRef.current = whole;
        soundEngine.playTick(whole <= 3);
      }

      if (remaining <= 0) {
        window.clearInterval(interval);
        finalizeRound(latestInputRef.current, true, false);
      }
    }, 80);

    return () => window.clearInterval(interval);
  }, [revealed, isPaused, finalizeRound]);

  useEffect(() => {
    if (revealed) {
      const t = window.setTimeout(() => nextBtnRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [revealed]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (revealed || isPaused) return;
    if (!input.trim()) return;
    finalizeRound(input, false, true);
  };

  const handleFillSuggestion = () => {
    if (!spellingSuggestion || revealed) return;
    setInput(spellingSuggestion.suggestion);
    setSpellingSuggestion(null);
    setRejectionMessage(null);
    window.setTimeout(() => inputRef.current?.focus(), 10);
  };

  const handleEndAndReport = () => {
    if (revealed) {
      const finalResults = [...results, revealed];
      emitRunFinished(revealed.tier === 'misfire' ? 'ship_destroyed' : 'quit_to_menu', finalResults);
      onComplete(finalResults);
      return;
    }
    if (results.length > 0) {
      emitRunFinished('quit_to_menu', results);
      onComplete(results);
      return;
    }
    const elapsed = Math.min(
      ROUND_DURATION_SECONDS,
      Math.max(0, (Date.now() - startTimeRef.current) / 1000),
    );
    const finalResults: RoundResult[] = [
      {
        promptId: currentPrompt.id,
        category: currentPrompt.category,
        question: currentPrompt.question,
        userInput: '',
        matchedCanonical: null,
        tier: 'misfire',
        points: 0,
        lightYears: 0,
        timeUsedSeconds: Number(elapsed.toFixed(1)),
        timedOut: false,
        fuzzyMatched: false,
        showcaseAnswers: pickShowcaseAnswers(currentPrompt),
      },
    ];
    emitRunFinished('quit_to_menu', finalResults);
    onComplete(finalResults);
  };

  const handleAdvance = () => {
    if (!revealed) return;
    const updated = [...results, revealed];

    // Endless Solo: if ship destroyed, go straight to full Mission Report
    if (isEndless && revealed.tier === 'misfire') {
      emitRunFinished('ship_destroyed', updated);
      onComplete(updated);
      return;
    }

    if (isEndless) {
      if (askedIdsRef.current.size >= PROMPT_BANK.length) {
        askedIdsRef.current.clear();
        for (const p of promptQueue) askedIdsRef.current.add(p.id);
        if (askedIdsRef.current.size >= PROMPT_BANK.length) {
          askedIdsRef.current.clear();
        }
      }
      const nextPrompt = pickNextEndlessPrompt(PROMPT_BANK, difficulty, askedIdsRef.current);
      askedIdsRef.current.add(nextPrompt.id);
      setPromptQueue((q) => [...q, nextPrompt]);
      setResults(updated);
      setIndex((prev) => prev + 1);
      return;
    }

    if (index + 1 >= promptQueue.length) {
      emitRunFinished('completed', updated);
      onComplete(updated);
    } else {
      setResults(updated);
      setIndex((prev) => prev + 1);
    }
  };

  const timerScale = Math.max(0, Math.min(1, timeLeft / ROUND_DURATION_SECONDS));
  const timerColor = timeLeft <= 5 ? 'var(--error)' : timeLeft <= 10 ? 'var(--secondary)' : 'var(--primary)';
  const isHullBreach = Boolean(revealed && revealed.tier === 'misfire');
  const revealMeta = revealed ? TIER_META[revealed.tier] : null;
  const diffMeta = DIFFICULTY_META[difficulty];
  const dynamicMaxScale = isEndless
    ? Math.max(MAX_MISSION_LIGHT_YEARS, Math.ceil((displayLy + 500) / 1000) * 1000)
    : MAX_MISSION_LIGHT_YEARS;

  const recentEndlessResults = results.slice(-6);

  return (
    <div className="hud-shell">
      <div className="scanlines" aria-hidden="true" />

      <SpaceFlightOverlay
        displayLy={displayLy}
        warping={warping}
        lastGainLy={lastGainLy}
        damaged={isHullBreach}
        pilotLabel={(callsign.trim() || 'PLAYER').toUpperCase()}
        maxScaleLy={dynamicMaxScale}
      />

      {/* Top Floating HUD Bar */}
      <header className="hud-topbar">
        <button
          type="button"
          onClick={() => setPauseOpen(true)}
          aria-label="Open Mission Menu"
          title="Mission Menu"
          className="vj-icon-btn"
          style={{ width: 40, height: 40 }}
        >
          <span className="material-symbols-outlined" aria-hidden="true">menu</span>
        </button>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <div className="hud-capsule">
            <span className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>DISTANCE</span>
            <span className="font-display tabular-nums" style={{ fontSize: 24, fontWeight: 700, color: warping ? 'var(--secondary)' : 'var(--primary)' }}>
              {displayLy.toLocaleString()} LY
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }} aria-label="Prompt progress">
              {isEndless ? (
                <>
                  {recentEndlessResults.map((r, i) => (
                    <span
                      key={`${r.promptId}-${i}`}
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 2,
                        background: r.tier === 'misfire' ? 'var(--error)' : 'var(--secondary)',
                        border: `1px solid ${r.tier === 'misfire' ? 'var(--error-container)' : 'var(--tertiary)'}`,
                        display: 'inline-block',
                      }}
                    />
                  ))}
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 2,
                      background: revealed ? (revealed.tier === 'misfire' ? 'var(--error)' : 'var(--secondary)') : 'var(--primary)',
                      border: '1px solid var(--primary-container)',
                      display: 'inline-block',
                    }}
                  />
                </>
              ) : (
                promptQueue.map((p, i) => {
                  const past = results[i];
                  const current = i === index ? revealed : null;
                  const done = past ?? current;
                  let bg = 'var(--surface-high)';
                  let border = 'var(--outline-variant)';
                  if (done) {
                    bg = done.tier === 'misfire' ? 'var(--error)' : 'var(--secondary)';
                    border = done.tier === 'misfire' ? 'var(--error-container)' : 'var(--tertiary)';
                  } else if (i === index) {
                    bg = 'var(--primary)';
                    border = 'var(--primary-container)';
                  }
                  return (
                    <span
                      key={p.id}
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 2,
                        background: bg,
                        border: `1px solid ${border}`,
                        display: 'inline-block',
                      }}
                    />
                  );
                })
              )}
            </div>
            <span className="font-label tabular-nums" style={{ fontSize: 10, color: 'var(--on-surface-variant)' }}>
              {isEndless
                ? `ENDLESS • PROMPT #${index + 1}`
                : `PROMPT ${index + 1} OF ${promptQueue.length}`}
            </span>
          </div>

          <div className="hud-capsule">
            <span className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>SCORE</span>
            <span className="font-display tabular-nums" style={{ fontSize: 24, fontWeight: 700, color: 'var(--secondary)' }}>
              {displayPoints}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={onOpenDiscoveryLog}
            aria-label="Open Discovery Log"
            className="vj-icon-btn"
            style={{ width: 40, height: 40 }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">menu_book</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            aria-label="Toggle sound"
            className="vj-icon-btn"
            style={{ width: 40, height: 40 }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {soundOn ? 'volume_up' : 'volume_off'}
            </span>
          </button>
        </div>
      </header>

      {/* Center Stage */}
      <main className="hud-center-stage">
        {!revealed ? (
          <section className="vj-panel" style={{ width: '100%', padding: '28px 30px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span className="font-label" style={{ fontSize: 11, color: 'var(--secondary)' }}>
                {isEndless ? `PROMPT #${index + 1}` : `PROMPT ${index + 1} OF ${promptQueue.length}`} • {currentPrompt.category.toUpperCase()}
              </span>
              <span className="font-label tabular-nums" style={{ fontSize: 11, color: diffMeta.color }}>
                {isEndless ? 'ENDLESS SOLO' : 'DAILY'} • {diffMeta.label.toUpperCase()} • MAX +1,000 LY
              </span>
            </div>

            <h1 className="font-display" style={{ margin: 0, fontSize: 'clamp(26px, 3.6vw, 36px)', lineHeight: 1.18, color: 'var(--on-surface)' }}>
              {currentPrompt.question}
            </h1>

            <p style={{ margin: 0, fontSize: 13, color: 'var(--on-surface-variant)', textAlign: 'center', paddingTop: 4 }}>
              ▲ rarer answers fly higher into space ▲
            </p>

            {currentPrompt.hint && (
              <div style={{ textAlign: 'center' }}>
                {showHint ? (
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--primary)' }}>
                    {currentPrompt.hint}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHint(true);
                      inputRef.current?.focus();
                    }}
                    className="font-label"
                    style={{ background: 'none', border: 'none', color: 'var(--outline)', fontSize: 10, cursor: 'pointer' }}
                  >
                    [ NEED A SIGNAL HINT? ]
                  </button>
                )}
              </div>
            )}
          </section>
        ) : isHullBreach ? (
          <section
            style={{
              width: '100%',
              borderRadius: 4,
              background: 'rgba(147, 0, 10, 0.88)',
              border: '2px solid var(--error)',
              padding: 28,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 14,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 48, color: 'var(--error)' }} aria-hidden="true">
              explosion
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="font-label" style={{ fontSize: 11, color: '#FFDAD6' }}>
                {revealed.timedOut ? 'TIME EXPIRED • HULL BREACH' : 'MISSION ABORTED'}
              </span>
              <h2 className="font-display" style={{ margin: 0, fontSize: 34, color: 'var(--error)' }}>
                {isEndless ? 'SPACESHIP DESTROYED' : 'SPACESHIP DAMAGED'}
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#FFDAD6', maxWidth: 520, lineHeight: 1.5 }}>
              {callsign.trim() || 'Player'} lost thruster lock at {targetLy.toLocaleString()} LY
              {revealed.userInput ? ` (“${revealed.userInput}” — no match)` : ''}.
            </p>

            <div style={{ width: '100%', marginTop: 6 }}>
              <div className="font-label" style={{ fontSize: 10, color: '#FFDAD6', marginBottom: 6 }}>
                VALID ANSWERS ACROSS TIERS
              </div>
              <div className="showcase-grid">
                {revealed.showcaseAnswers.map((item) => {
                  const m = TIER_META[item.tier];
                  return (
                    <div key={item.tier} className="showcase-item" style={{ textAlign: 'left' }}>
                      <div className="font-label" style={{ fontSize: 10, color: m.color }}>
                        {m.label.toUpperCase()} (+{m.lightYears} LY)
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                        {item.canonical}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ) : (
          revealMeta && (
            <section style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>
              <Spaceship2D warping={warping} size={74} />

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <span className="font-display" style={{ fontSize: 38, fontWeight: 700, color: revealMeta.color, letterSpacing: '0.04em' }}>
                  {revealMeta.label.toUpperCase()}
                </span>
                <span style={{ fontSize: 18, color: 'var(--on-surface)' }}>
                  &ldquo;{revealed.matchedCanonical}&rdquo;
                  {revealed.fuzzyMatched && (
                    <span style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginLeft: 8 }}>
                      (close spelling!)
                    </span>
                  )}
                </span>
                <span className="font-label tabular-nums" style={{ fontSize: 15, fontWeight: 700, color: 'var(--secondary)' }}>
                  +{revealed.points} PTS • warp +{revealed.lightYears.toLocaleString()} LY
                </span>
              </div>

              {revealed.fact && (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--on-surface-variant)', maxWidth: 560, lineHeight: 1.55 }}>
                  {revealed.fact}
                </p>
              )}

              <div style={{ width: '100%', marginTop: 4 }}>
                <div className="font-label" style={{ fontSize: 10, color: 'var(--outline)', marginBottom: 6 }}>
                  RARITY SPECTRUM EXAMPLES
                </div>
                <div className="showcase-grid">
                  {revealed.showcaseAnswers.map((item) => {
                    const m = TIER_META[item.tier];
                    return (
                      <div key={item.tier} className="showcase-item" style={{ textAlign: 'left' }}>
                        <div className="font-label" style={{ fontSize: 10, color: m.color }}>
                          {m.label.toUpperCase()} (+{m.lightYears} LY)
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                          {item.canonical}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )
        )}
      </main>

      {/* Bottom Action Dock */}
      <footer className="hud-bottom-dock">
        <div style={{ maxWidth: 680, margin: '0 auto' }}>
          {!revealed ? (
            <div>
              <form onSubmit={handleSubmit} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: '9999px',
                    background: 'var(--surface-container)',
                    border: `2px solid ${timerColor}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <span className="font-label tabular-nums" style={{ fontSize: 16, fontWeight: 700, color: timerColor }}>
                    {Math.ceil(timeLeft)}
                  </span>
                </div>

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <input
                    key={shakeCount > 0 ? `shake-${shakeCount}` : 'steady'}
                    ref={inputRef}
                    type="text"
                    placeholder="type one cosmic or rare answer..."
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      if (rejectionMessage) setRejectionMessage(null);
                      if (spellingSuggestion) setSpellingSuggestion(null);
                    }}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`vj-input ${shakeCount > 0 ? 'shake' : ''}`}
                    style={{
                      background: 'var(--surface-low)',
                      borderColor: shakeCount > 0 && rejectionMessage ? 'var(--error)' : 'var(--primary)',
                      fontSize: 16,
                      padding: '10px 14px',
                    }}
                  />
                  <div style={{ width: '100%', height: 4, borderRadius: 2, background: 'var(--surface-high)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: '100%',
                        background: timerColor,
                        transformOrigin: 'left',
                        transform: `scaleX(${timerScale})`,
                        transition: 'transform 80ms linear',
                      }}
                    />
                  </div>
                </div>

                <button type="submit" className="hud-warp-btn" disabled={!input.trim()}>
                  WARP
                </button>
              </form>

              {/* Smart Spelling Suggestion Banner ("Do you mean: lian -> Lion?") */}
              {spellingSuggestion && (
                <div
                  className="vj-panel-high"
                  style={{
                    marginTop: 10,
                    padding: '8px 12px',
                    borderColor: 'var(--secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="font-label" style={{ fontSize: 12, color: 'var(--secondary)' }}>
                    DO YOU MEAN: {spellingSuggestion.input} → {spellingSuggestion.suggestion.toUpperCase()}?
                  </span>
                  <button
                    type="button"
                    onClick={handleFillSuggestion}
                    className="vj-secondary-btn"
                    style={{ padding: '5px 12px', fontSize: 11, borderColor: 'var(--secondary)', color: 'var(--secondary)' }}
                  >
                    FILL &ldquo;{spellingSuggestion.suggestion.toUpperCase()}&rdquo;
                  </button>
                </div>
              )}

              <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {rejectionMessage ? (
                    <span className="font-label" style={{ fontSize: 11, color: 'var(--error)' }}>
                      {rejectionMessage}
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--outline)' }}>
                      Keep guessing while time remains
                    </span>
                  )}
                  {rejectedAttempts.map((attempt) => (
                    <span
                      key={attempt}
                      style={{
                        padding: '2px 7px',
                        borderRadius: 2,
                        fontSize: 11,
                        background: 'rgba(147, 0, 10, 0.35)',
                        border: '1px solid var(--error)',
                        color: 'var(--error)',
                        textDecoration: 'line-through',
                      }}
                    >
                      {attempt}
                    </span>
                  ))}
                </div>

                {isEndless ? (
                  <button
                    type="button"
                    onClick={handleEndAndReport}
                    className="font-label"
                    style={{ background: 'none', border: 'none', color: 'var(--secondary)', fontSize: 11, cursor: 'pointer' }}
                  >
                    QUIT &amp; REPORT →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => finalizeRound('', false, false)}
                    className="font-label"
                    style={{ background: 'none', border: 'none', color: 'var(--on-surface-variant)', fontSize: 11, cursor: 'pointer' }}
                  >
                    PASS →
                  </button>
                )}
              </div>
            </div>
          ) : isHullBreach ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button ref={nextBtnRef} type="button" className="hud-next-btn" onClick={handleAdvance}>
                <span>
                  {isEndless || index + 1 >= promptQueue.length
                    ? 'VIEW MISSION REPORT'
                    : 'WARP HIGHER'}
                </span>
                <span className="material-symbols-outlined" aria-hidden="true">
                  {isEndless ? 'assignment' : 'arrow_upward'}
                </span>
              </button>
              {mode !== 'daily' && (
                <button
                  type="button"
                  onClick={() => {
                    const combined = revealed ? [...results, revealed] : results;
                    emitRunFinished('restarted', combined);
                    onRelaunch();
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 22px',
                    borderRadius: 2,
                    background: 'var(--error)',
                    color: '#690005',
                    border: '2px solid var(--error-container)',
                    fontFamily: 'var(--font-label)',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">rocket_launch</span>
                  <span>RELAUNCH</span>
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button ref={nextBtnRef} type="button" className="hud-next-btn" onClick={handleAdvance}>
                <span>
                  {!isEndless && index + 1 >= promptQueue.length ? 'VIEW MISSION REPORT' : 'WARP HIGHER'}
                </span>
                <span className="material-symbols-outlined" aria-hidden="true">arrow_upward</span>
              </button>
              {isEndless && (
                <button
                  type="button"
                  onClick={() => {
                    const finalResults = [...results, revealed];
                    emitRunFinished('quit_to_menu', finalResults);
                    onComplete(finalResults);
                  }}
                  className="vj-secondary-btn"
                >
                  QUIT &amp; REPORT
                </button>
              )}
            </div>
          )}
        </div>
      </footer>

      {pauseOpen && (
        <PauseMenuModal
          title={isEndless ? 'ENDLESS SOLO' : 'DAILY MISSION'}
          canEndAndReport={isEndless}
          canRestart={isEndless}
          soundOn={soundOn}
          onResume={() => setPauseOpen(false)}
          onEndAndReport={() => {
            setPauseOpen(false);
            handleEndAndReport();
          }}
          onRestart={() => {
            setPauseOpen(false);
            const combined = revealed ? [...results, revealed] : results;
            emitRunFinished('restarted', combined);
            onRelaunch();
          }}
          onOpenDiscoveryLog={() => {
            setPauseOpen(false);
            onOpenDiscoveryLog();
          }}
          onToggleSound={onToggleSound}
          onBackToMainMenu={() => {
            setPauseOpen(false);
            const combined = revealed ? [...results, revealed] : results;
            emitRunFinished('quit_to_menu', combined);
            onOpenMenu();
          }}
        />
      )}
    </div>
  );
}
