import { useEffect, useRef, useState } from 'react';
import type { DifficultyLevel, MissionRecord, PlayerStats } from '../types/game';
import { DIFFICULTY_META, TIER_META } from '../engine/matcher';
import { getMissionNumber } from '../engine/daily';

export type LaunchModeChoice = 'daily' | 'solo' | 'multiplayer';

interface MissionLobbyProps {
  dateKey: string;
  callsign: string;
  onChangeCallsign: (val: string) => void;
  selectedDifficulty: DifficultyLevel;
  onChangeDifficulty: (lvl: DifficultyLevel) => void;
  dailyRecord: MissionRecord | null;
  stats: PlayerStats;
  publicRoomCount: number;
  onStartDaily: () => void;
  onViewDailySummary: () => void;
  onStartUnlimited: () => void;
  onOpenMultiplayer: () => void;
}

function getCountdownToMidnight(): string {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diffMs = Math.max(0, midnight.getTime() - now.getTime());
  const hrs = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  const secs = Math.floor((diffMs % 60000) / 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const DIFFICULTIES: DifficultyLevel[] = ['easy', 'medium', 'hard', 'abyss'];

export function MissionLobby({
  dateKey,
  callsign,
  onChangeCallsign,
  selectedDifficulty,
  onChangeDifficulty,
  dailyRecord,
  stats,
  publicRoomCount,
  onStartDaily,
  onViewDailySummary,
  onStartUnlimited,
  onOpenMultiplayer,
}: MissionLobbyProps) {
  const [selectedMode, setSelectedMode] = useState<LaunchModeChoice>('multiplayer');
  const [countdown, setCountdown] = useState(getCountdownToMidnight);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const missionNum = getMissionNumber(dateKey);
  const hasName = callsign.trim().length > 0;

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(getCountdownToMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const tiers = [
    TIER_META.orbit,
    TIER_META.lunar,
    TIER_META.nebula,
    TIER_META.pulsar,
    TIER_META.singularity,
  ];

  const handleLaunch = () => {
    if (!callsign.trim()) {
      setNameError('Please enter your name before starting.');
      nameInputRef.current?.focus();
      return;
    }

    if (selectedMode === 'multiplayer') {
      onOpenMultiplayer();
    } else if (selectedMode === 'daily') {
      if (dailyRecord) {
        onViewDailySummary();
      } else {
        onStartDaily();
      }
    } else {
      onStartUnlimited();
    }
  };

  const ctaLabel = !hasName
    ? 'ENTER YOUR NAME TO START'
    : selectedMode === 'multiplayer'
      ? 'OPEN MULTIPLAYER ROOMS'
      : selectedMode === 'daily'
        ? dailyRecord
          ? `VIEW DAILY #${missionNum} LOG`
          : `LAUNCH DAILY #${missionNum}`
        : 'LAUNCH SOLO RUN';

  return (
    <main className="vj-launch-grid">
      {/* Left: Title, Callsign, Question Level & Mode Selector */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="vj-season-badge">
            SEASON 04 • DEEP VOID OBSCURITY EXPEDITION
          </span>
          <h1 className="vj-hero-title">
            THINK RARE. FLY DEEPER INTO THE COSMOS.
          </h1>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--on-surface-variant)', maxWidth: 620 }}>
            Every valid answer fires your warp thrusters farther from Earth. Answer across{' '}
            <strong style={{ color: 'var(--on-surface)' }}>
              General Knowledge, Scary Facts, Deep Sea, Animals, Countries, Food &amp; History
            </strong>{' '}
            — obscure picks launch up to <strong style={{ color: 'var(--primary)' }}>7,000 LY</strong>.
          </p>
        </div>

        {/* Launch Console Panel */}
        <div className="vj-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            {/* Player Name Input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <label htmlFor="player-name" className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
                  YOUR NAME
                </label>
                <span
                  className="font-label"
                  style={{
                    fontSize: 10,
                    color: nameError ? 'var(--error)' : hasName ? 'var(--success)' : 'var(--secondary)',
                  }}
                >
                  {nameError ? 'REQUIRED' : hasName ? 'READY' : '* REQUIRED'}
                </span>
              </div>
              <input
                ref={nameInputRef}
                id="player-name"
                type="text"
                required
                className="vj-input font-label"
                style={{
                  letterSpacing: '0.04em',
                  borderColor: nameError ? 'var(--error)' : !hasName ? 'var(--secondary)' : undefined,
                }}
                value={callsign}
                maxLength={16}
                onChange={(e) => {
                  onChangeCallsign(e.target.value);
                  if (nameError && e.target.value.trim()) {
                    setNameError(null);
                  }
                }}
                placeholder="Enter your name..."
              />
              {nameError && (
                <span role="alert" style={{ fontSize: 11, color: 'var(--error)' }}>
                  {nameError}
                </span>
              )}
            </div>

            {/* Telemetry Mini Stats */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
                MISSION TELEMETRY
              </span>
              <div
                className="vj-panel-low"
                style={{
                  padding: '9px 14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 12,
                }}
              >
                <span style={{ color: 'var(--on-surface-variant)' }}>
                  STREAK: <strong style={{ color: 'var(--secondary)' }}>{stats.currentStreak}D</strong>
                </span>
                <span style={{ color: 'var(--on-surface-variant)' }}>
                  SINGULARITIES: <strong style={{ color: 'var(--primary)' }}>{stats.singularityCount}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Question Difficulty Selector */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <span className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
                QUESTION LEVEL (SELECT BEFORE LAUNCH)
              </span>
              <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                {DIFFICULTY_META[selectedDifficulty].description}
              </span>
            </div>

            <div className="vj-diff-grid">
              {DIFFICULTIES.map((lvl) => {
                const m = DIFFICULTY_META[lvl];
                const active = selectedDifficulty === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onChangeDifficulty(lvl)}
                    style={{
                      padding: '10px 8px',
                      borderRadius: 2,
                      cursor: 'pointer',
                      textAlign: 'left',
                      background: active ? m.badgeBg : 'var(--surface-low)',
                      border: active ? `2px solid ${m.color}` : '2px solid var(--outline-variant)',
                      color: active ? m.color : 'var(--on-surface)',
                      transition: 'border-color 80ms ease-out',
                    }}
                  >
                    <div className="font-label" style={{ fontSize: 12, fontWeight: 700, color: m.color }}>
                      {m.label.toUpperCase()}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 3 }}>
                      {m.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode Selector */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="font-label" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
              MISSION MODE
            </span>
            <div className="vj-mode-grid">
              <button
                type="button"
                onClick={() => setSelectedMode('multiplayer')}
                className={selectedMode === 'multiplayer' ? 'vj-panel-high' : 'vj-panel-low'}
                style={{
                  padding: 12,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <span
                  className="material-symbols-outlined"
                  style={{ color: selectedMode === 'multiplayer' ? 'var(--primary)' : 'var(--success)', fontSize: 22 }}
                  aria-hidden="true"
                >
                  groups
                </span>
                <div>
                  <div
                    className="font-label"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: selectedMode === 'multiplayer' ? 'var(--primary)' : 'var(--on-surface)',
                    }}
                  >
                    MULTIPLAYER ROOMS
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 4, lineHeight: 1.45 }}>
                    Public or private link (max 4). {publicRoomCount} open.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMode('daily')}
                className={selectedMode === 'daily' ? 'vj-panel-high' : 'vj-panel-low'}
                style={{
                  padding: 12,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <span
                  className="material-symbols-outlined"
                  style={{ color: 'var(--primary)', fontSize: 22 }}
                  aria-hidden="true"
                >
                  calendar_today
                </span>
                <div>
                  <div
                    className="font-label"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: selectedMode === 'daily' ? 'var(--primary)' : 'var(--on-surface)',
                    }}
                  >
                    DAILY #{missionNum}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 4, lineHeight: 1.45 }}>
                    {dailyRecord ? `Done (${dailyRecord.totalLightYears} LY)` : `Reset ${countdown}`}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMode('solo')}
                className={selectedMode === 'solo' ? 'vj-panel-high' : 'vj-panel-low'}
                style={{
                  padding: 12,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <span
                  className="material-symbols-outlined"
                  style={{ color: 'var(--secondary)', fontSize: 22 }}
                  aria-hidden="true"
                >
                  person
                </span>
                <div>
                  <div
                    className="font-label"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: selectedMode === 'solo' ? 'var(--primary)' : 'var(--on-surface)',
                    }}
                  >
                    ENDLESS SOLO
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 4, lineHeight: 1.45 }}>
                    Endless prompts until ship destroyed or quit.
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Launch CTA Row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingTop: 4 }}>
            <button
              type="button"
              className="vj-primary-btn"
              onClick={handleLaunch}
              aria-disabled={!hasName}
              style={{ opacity: hasName ? 1 : 0.72 }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {hasName ? 'rocket_launch' : 'lock'}
              </span>
              <span>{ctaLabel}</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="font-label" style={{ fontSize: 11, color: 'var(--outline)' }}>
                  PERSONAL BEST
                </span>
                <span className="font-label tabular-nums" style={{ fontSize: 16, fontWeight: 700, color: 'var(--secondary)' }}>
                  {stats.bestScore.toLocaleString()} LY
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Right: Ship Bay & Propulsion Rarity Tiers */}
      <aside style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <article className="vj-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: 21, color: 'var(--primary)' }}>
                PROBE MK-IV
              </h2>
              <p className="font-label" style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--secondary)' }}>
                ION-TRIVIA DRIVE READY
              </p>
            </div>
            <span className="font-label tabular-nums" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
              MAX: 1,000 LY/Q
            </span>
          </header>

          <div
            style={{
              borderRadius: 2,
              overflow: 'hidden',
              border: '2px solid var(--outline-variant)',
              background: 'var(--surface-lowest)',
              aspectRatio: '16 / 9',
            }}
          >
            <img
              src="/probe-mk4.jpg"
              alt="Pixel art Probe MK-IV spacecraft with glowing cyan ion thrusters"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', imageRendering: 'pixelated' }}
            />
          </div>
        </article>

        {/* Rarity Thruster Table */}
        <article className="vj-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
              OBSCURITY THRUSTERS
            </span>
            <span className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>
              RARER = FARTHER
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {tiers.map((t) => (
              <div
                key={t.tier}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '7px 10px',
                  borderRadius: 2,
                  background: t.badgeBg,
                  border: `1px solid ${t.color}55`,
                }}
              >
                <span className="font-label" style={{ fontSize: 11, fontWeight: 700, color: t.color }}>
                  {t.label.toUpperCase()}
                </span>
                <span className="font-label tabular-nums" style={{ fontSize: 11, color: 'var(--on-surface)' }}>
                  +{t.lightYears.toLocaleString()} LY ({t.points} PTS)
                </span>
              </div>
            ))}
          </div>
        </article>
      </aside>
    </main>
  );
}
