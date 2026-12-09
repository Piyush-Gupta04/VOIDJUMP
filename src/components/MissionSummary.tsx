import { useState } from 'react';
import type { MissionRecord, RarityTier } from '../types/game';
import {
  DIFFICULTY_META,
  getCosmicZone,
  MAX_MISSION_LIGHT_YEARS,
  TIER_META,
} from '../engine/matcher';
import { getMissionNumber } from '../engine/daily';
import { buildShareText } from '../engine/storage';
import { TrajectoryGauge } from './TrajectoryGauge';

interface MissionSummaryProps {
  record: MissionRecord;
  onPlayUnlimited: () => void;
  onBackToLobby: () => void;
}

export function MissionSummary({
  record,
  onPlayUnlimited,
  onBackToLobby,
}: MissionSummaryProps) {
  const [copied, setCopied] = useState(false);
  const zone = getCosmicZone(record.totalLightYears);
  const missionNum = getMissionNumber(record.dateKey);
  const diffMeta = DIFFICULTY_META[record.difficulty];

  const totalTimeSeconds = record.results.reduce((sum, r) => sum + r.timeUsedSeconds, 0);
  const avgTimeSeconds = record.results.length > 0 ? totalTimeSeconds / record.results.length : 0;
  const correctCount = record.results.filter((r) => r.tier !== 'misfire').length;

  const tierCounts = record.results.reduce<Record<RarityTier, number>>(
    (acc, r) => {
      acc[r.tier] += 1;
      return acc;
    },
    { singularity: 0, pulsar: 0, nebula: 0, lunar: 0, orbit: 0, misfire: 0 },
  );

  const handleCopy = async () => {
    const text = buildShareText(record);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <div className="vj-play-layout">
      <div className="vj-panel" style={{ padding: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="vj-status-badge">
              <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">assignment</span>
              <span>
                {record.mode === 'daily'
                  ? `DAILY #${missionNum} MISSION REPORT`
                  : 'ENDLESS SOLO MISSION REPORT'}
              </span>
            </span>
            <span
              className="font-label"
              style={{
                padding: '4px 8px',
                borderRadius: 2,
                fontSize: 11,
                background: diffMeta.badgeBg,
                border: `1px solid ${diffMeta.color}`,
                color: diffMeta.color,
              }}
            >
              {diffMeta.label.toUpperCase()} LEVEL
            </span>
          </div>

          <span style={{ fontSize: 15 }}>
            {record.results.map((r) => TIER_META[r.tier].emoji).join(' ')}
          </span>
        </div>

        <h1 className="font-display tabular-nums" style={{ fontSize: 'clamp(30px, 4vw, 42px)', margin: '14px 0 6px' }}>
          {record.totalLightYears.toLocaleString()} LY{' '}
          {record.mode === 'daily' && (
            <span className="font-label" style={{ color: 'var(--primary)', fontSize: 15 }}>
              / {MAX_MISSION_LIGHT_YEARS.toLocaleString()} LY
            </span>
          )}
        </h1>

        <p style={{ margin: '0 0 16px', color: 'var(--on-surface-variant)', fontSize: 13 }}>
          Zone: <strong style={{ color: 'var(--secondary)' }}>{zone.name.toUpperCase()}</strong> •{' '}
          Score: <strong className="font-label tabular-nums" style={{ color: 'var(--on-surface)' }}>{record.totalPoints} PTS</strong>
        </p>

        {/* Report Telemetry Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 8, marginBottom: 16 }}>
          <div className="vj-panel-low" style={{ padding: '10px 12px' }}>
            <div className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>QUESTIONS</div>
            <div className="font-display tabular-nums" style={{ fontSize: 22, color: 'var(--primary)' }}>
              {correctCount}/{record.results.length} HIT
            </div>
          </div>
          <div className="vj-panel-low" style={{ padding: '10px 12px' }}>
            <div className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>TOTAL TIME</div>
            <div className="font-display tabular-nums" style={{ fontSize: 22, color: 'var(--secondary)' }}>
              {totalTimeSeconds.toFixed(1)}S
            </div>
          </div>
          <div className="vj-panel-low" style={{ padding: '10px 12px' }}>
            <div className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>AVG SPEED</div>
            <div className="font-display tabular-nums" style={{ fontSize: 22, color: 'var(--success)' }}>
              {avgTimeSeconds.toFixed(1)}S / Q
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
          {(['singularity', 'pulsar', 'nebula', 'lunar', 'orbit', 'misfire'] as RarityTier[]).map(
            (tier) => {
              const count = tierCounts[tier];
              if (count === 0) return null;
              const m = TIER_META[tier];
              return (
                <span
                  key={tier}
                  className="font-label tabular-nums"
                  style={{
                    padding: '4px 10px',
                    borderRadius: 2,
                    fontSize: 11,
                    fontWeight: 700,
                    background: m.badgeBg,
                    color: m.color,
                    border: `1px solid ${m.color}`,
                  }}
                >
                  {m.label.toUpperCase()} ×{count}
                </span>
              );
            },
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 24 }}>
          <button type="button" className="vj-primary-btn" onClick={handleCopy}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
              {copied ? 'check' : 'content_copy'}
            </span>
            <span>{copied ? 'REPORT COPIED!' : 'SHARE SCORECARD'}</span>
          </button>
          <button type="button" className="vj-secondary-btn" onClick={onPlayUnlimited}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">replay</span>
            <span>NEW SOLO RUN</span>
          </button>
          <button type="button" className="vj-secondary-btn" onClick={onBackToLobby}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">home</span>
            <span>MAIN MENU</span>
          </button>
        </div>

        <div className="font-label" style={{ fontSize: 11, color: 'var(--primary)', marginBottom: 10 }}>
          DETAILED QUESTION &amp; DISTANCE REPORT ({record.results.length})
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {record.results.map((r, i) => {
            const m = TIER_META[r.tier];
            const singularityExample = r.showcaseAnswers.find((s) => s.tier === 'singularity');
            return (
              <div
                key={`${r.promptId}-${i}`}
                className="vj-panel-low"
                style={{
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>
                      #{i + 1} • {r.category.toUpperCase()}
                    </span>
                    <span
                      className="font-label tabular-nums"
                      style={{
                        fontSize: 10,
                        color: 'var(--primary)',
                        background: 'var(--surface-lowest)',
                        padding: '1px 6px',
                        borderRadius: 2,
                        border: '1px solid var(--outline-variant)',
                      }}
                    >
                      TIME: {r.timeUsedSeconds.toFixed(1)}S
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>
                    {r.question}
                  </div>
                  <div style={{ fontSize: 13, marginTop: 5, color: 'var(--on-surface-variant)' }}>
                    Your answer:{' '}
                    <strong style={{ color: m.color }}>
                      {r.matchedCanonical ?? (r.userInput ? `“${r.userInput}” (No match)` : r.timedOut ? 'Time Expired' : 'Quit / Ended')}
                    </strong>
                    {singularityExample && r.tier !== 'singularity' && (
                      <span style={{ color: 'var(--outline)', marginLeft: 10 }}>
                        • Singularity pick:{' '}
                        <em style={{ color: 'var(--primary)' }}>{singularityExample.canonical}</em>
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div className="font-label tabular-nums" style={{ fontWeight: 700, color: m.color, fontSize: 14 }}>
                    +{r.lightYears.toLocaleString()} LY
                  </div>
                  <div className="font-label" style={{ fontSize: 10, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                    {m.label.toUpperCase()}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <TrajectoryGauge lightYears={record.totalLightYears} points={record.totalPoints} />
    </div>
  );
}
