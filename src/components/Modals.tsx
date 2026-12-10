import { useState } from 'react';
import { DISCOVERY_TIMELINE, type DiscoveryCategory } from '../data/discoveries';
import type { PlayerStats } from '../types/game';
import { FONT_OPTIONS } from '../engine/fonts';
import { TIER_META } from '../engine/matcher';

interface ModalProps {
  onClose: () => void;
}

export function HowToPlayModal({ onClose }: ModalProps) {
  const tiers = [
    TIER_META.singularity,
    TIER_META.pulsar,
    TIER_META.nebula,
    TIER_META.lunar,
    TIER_META.orbit,
  ];

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="How to play">
      <div className="vj-panel modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 className="font-display" style={{ margin: 0, fontSize: 24, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="material-symbols-outlined" aria-hidden="true">rocket_launch</span>
            FLIGHT MANUAL
          </h2>
          <button type="button" className="vj-icon-btn" onClick={onClose} aria-label="Close">
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>

        <p style={{ color: 'var(--on-surface-variant)', fontSize: 14, lineHeight: 1.6, marginTop: 0 }}>
          <strong style={{ color: 'var(--on-surface)' }}>VOIDJUMP.IO</strong> rewards obscure knowledge
          just like <em>krillion.io</em>. You have <strong>25 seconds</strong> per prompt across{' '}
          <strong>Easy, Medium, Hard, and Abyss</strong> levels.
        </p>

        <ul style={{ color: 'var(--on-surface)', fontSize: 13, lineHeight: 1.7, paddingLeft: 18 }}>
          <li>
            <strong>Daily vs Endless Solo:</strong> Daily missions run 7 global prompts; Endless Solo continues until your ship is destroyed or you quit, then generates a full report.
          </li>
          <li>
            <strong>Spelling suggestions &amp; retries:</strong> Wrong guesses never end your turn while time remains, and close spellings suggest fixes like <em>lian → Lion</em>.
          </li>
          <li>
            <strong>Discovery Log:</strong> Reaching higher distances unlocks real important facts, scary facts, and deep cosmic knowledge!
          </li>
        </ul>

        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tiers.map((t) => (
            <div
              key={t.tier}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '9px 12px',
                borderRadius: 2,
                background: t.badgeBg,
                border: `1px solid ${t.color}`,
              }}
            >
              <div>
                <div className="font-label" style={{ fontWeight: 700, color: t.color, fontSize: 12 }}>
                  {t.label.toUpperCase()}
                </div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                  {t.subtitle}
                </div>
              </div>
              <div className="font-label tabular-nums" style={{ fontWeight: 700, fontSize: 12 }}>
                +{t.lightYears} LY
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface StatsModalProps extends ModalProps {
  stats: PlayerStats;
}

const CAT_COLORS: Record<DiscoveryCategory, { color: string; bg: string }> = {
  'IMPORTANT FACT': { color: '#FFB95F', bg: 'rgba(255, 185, 95, 0.14)' },
  'SCARY FACT': { color: '#FFB4AB', bg: 'rgba(147, 0, 10, 0.42)' },
  KNOWLEDGE: { color: '#8AEBFF', bg: 'rgba(138, 235, 255, 0.12)' },
};

export function StatsModal({ stats, onClose }: StatsModalProps) {
  const [filter, setFilter] = useState<'ALL' | DiscoveryCategory>('ALL');
  const highestDistance = stats.bestScore;
  const unlockedAll = DISCOVERY_TIMELINE.filter((d) => d.distanceLy <= highestDistance);
  const filteredEntries =
    filter === 'ALL'
      ? DISCOVERY_TIMELINE
      : DISCOVERY_TIMELINE.filter((d) => d.category === filter);

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Deep-Space Discovery Log">
      <div
        className="vj-panel modal-panel"
        style={{ maxWidth: 680 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h2 className="font-display" style={{ margin: 0, fontSize: 26, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="material-symbols-outlined" aria-hidden="true">menu_book</span>
              DEEP-SPACE DISCOVERY LOG
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Facts, scary anomalies &amp; cosmic knowledge unlocked up to your highest distance:{' '}
              <strong className="font-label" style={{ color: 'var(--secondary)' }}>
                {highestDistance.toLocaleString()} LY
              </strong>
            </p>
          </div>
          <button type="button" className="vj-icon-btn" onClick={onClose} aria-label="Close">
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>

        {/* Telemetry Summary Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 14 }}>
          <div className="vj-panel-low" style={{ padding: '9px 10px' }}>
            <div className="font-label" style={{ fontSize: 9, color: 'var(--outline)' }}>HIGHEST RUN</div>
            <div className="font-display tabular-nums" style={{ fontSize: 20, color: 'var(--secondary)' }}>
              {highestDistance.toLocaleString()} LY
            </div>
          </div>
          <div className="vj-panel-low" style={{ padding: '9px 10px' }}>
            <div className="font-label" style={{ fontSize: 9, color: 'var(--outline)' }}>UNLOCKED</div>
            <div className="font-display tabular-nums" style={{ fontSize: 20, color: 'var(--primary)' }}>
              {unlockedAll.length}/{DISCOVERY_TIMELINE.length}
            </div>
          </div>
          <div className="vj-panel-low" style={{ padding: '9px 10px' }}>
            <div className="font-label" style={{ fontSize: 9, color: 'var(--outline)' }}>STREAK</div>
            <div className="font-display tabular-nums" style={{ fontSize: 20, color: 'var(--success)' }}>
              {stats.currentStreak}D
            </div>
          </div>
          <div className="vj-panel-low" style={{ padding: '9px 10px' }}>
            <div className="font-label" style={{ fontSize: 9, color: 'var(--outline)' }}>ALL-TIME</div>
            <div className="font-display tabular-nums" style={{ fontSize: 20, color: 'var(--on-surface)' }}>
              {stats.totalLightYearsAllTime.toLocaleString()} LY
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          {(['ALL', 'IMPORTANT FACT', 'SCARY FACT', 'KNOWLEDGE'] as const).map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className="font-label"
                style={{
                  padding: '6px 10px',
                  borderRadius: 2,
                  fontSize: 10,
                  cursor: 'pointer',
                  border: active ? '2px solid var(--primary)' : '2px solid var(--outline-variant)',
                  background: active ? 'var(--surface-high)' : 'var(--surface-low)',
                  color: active ? 'var(--primary)' : 'var(--on-surface-variant)',
                }}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* Discovery Timeline List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 380, overflowY: 'auto', paddingRight: 4 }}>
          {filteredEntries.map((entry) => {
            const unlocked = entry.distanceLy <= highestDistance;
            const style = CAT_COLORS[entry.category];

            if (!unlocked) {
              return (
                <div
                  key={entry.id}
                  className="vj-panel-low"
                  style={{
                    padding: '12px 14px',
                    opacity: 0.65,
                    borderStyle: 'dashed',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div>
                    <div className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>
                      SIGNAL LOCKED • {entry.category}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--outline)', marginTop: 3 }}>
                      Fly to <strong className="font-label" style={{ color: 'var(--on-surface-variant)' }}>{entry.distanceLy.toLocaleString()} LY</strong> in a single run to unlock this discovery.
                    </div>
                  </div>
                  <span className="material-symbols-outlined" style={{ color: 'var(--outline)', fontSize: 20 }} aria-hidden="true">
                    lock
                  </span>
                </div>
              );
            }

            return (
              <div
                key={entry.id}
                style={{
                  padding: '13px 15px',
                  borderRadius: 2,
                  background: style.bg,
                  border: `1px solid ${style.color}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="font-label" style={{ fontSize: 10, fontWeight: 700, color: style.color }}>
                    {entry.category}
                  </span>
                  <span
                    className="font-label tabular-nums"
                    style={{
                      fontSize: 10,
                      color: 'var(--on-surface)',
                      background: 'var(--surface-lowest)',
                      padding: '2px 6px',
                      borderRadius: 2,
                      border: '1px solid var(--outline-variant)',
                    }}
                  >
                    DISCOVERED AT {entry.distanceLy.toLocaleString()} LY
                  </span>
                </div>
                <div className="font-display" style={{ fontSize: 20, fontWeight: 700, marginTop: 4, color: 'var(--on-surface)' }}>
                  {entry.title}
                </div>
                <p style={{ margin: '5px 0 0', fontSize: 13, lineHeight: 1.55, color: 'var(--on-surface-variant)' }}>
                  {entry.fact}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface PauseMenuModalProps {
  title: string;
  canEndAndReport?: boolean;
  canRestart?: boolean;
  soundOn: boolean;
  onResume: () => void;
  onEndAndReport?: () => void;
  onRestart?: () => void;
  onOpenDiscoveryLog: () => void;
  onOpenSettings?: () => void;
  onToggleSound: () => void;
  onBackToMainMenu: () => void;
}

export function PauseMenuModal({
  title,
  canEndAndReport = false,
  canRestart = false,
  soundOn,
  onResume,
  onEndAndReport,
  onRestart,
  onOpenDiscoveryLog,
  onOpenSettings,
  onToggleSound,
  onBackToMainMenu,
}: PauseMenuModalProps) {
  return (
    <div className="modal-backdrop" onClick={onResume} role="dialog" aria-modal="true" aria-label="Mission Pause Menu">
      <div className="vj-panel modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <span className="font-label" style={{ fontSize: 10, color: 'var(--secondary)' }}>
              FLIGHT PAUSED
            </span>
            <h2 className="font-display" style={{ margin: '2px 0 0', fontSize: 26, color: 'var(--primary)' }}>
              {title}
            </h2>
          </div>
          <button type="button" className="vj-icon-btn" onClick={onResume} aria-label="Resume">
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button type="button" className="vj-primary-btn" style={{ width: '100%' }} onClick={onResume}>
            <span className="material-symbols-outlined" aria-hidden="true">play_arrow</span>
            <span>RESUME MISSION</span>
          </button>

          {canEndAndReport && onEndAndReport && (
            <button
              type="button"
              className="vj-secondary-btn"
              style={{ width: '100%', borderColor: 'var(--secondary)', color: 'var(--secondary)' }}
              onClick={onEndAndReport}
            >
              <span className="material-symbols-outlined" aria-hidden="true">assignment</span>
              <span>END RUN &amp; VIEW REPORT</span>
            </button>
          )}

          {canRestart && onRestart && (
            <button type="button" className="vj-secondary-btn" style={{ width: '100%' }} onClick={onRestart}>
              <span className="material-symbols-outlined" aria-hidden="true">replay</span>
              <span>RESTART FROM 0 LY</span>
            </button>
          )}

          <button type="button" className="vj-secondary-btn" style={{ width: '100%' }} onClick={onOpenDiscoveryLog}>
            <span className="material-symbols-outlined" aria-hidden="true">menu_book</span>
            <span>DISCOVERY LOG</span>
          </button>

          {onOpenSettings && (
            <button type="button" className="vj-secondary-btn" style={{ width: '100%' }} onClick={onOpenSettings}>
              <span className="material-symbols-outlined" aria-hidden="true">settings</span>
              <span>SETTINGS &amp; FONTS</span>
            </button>
          )}

          <button type="button" className="vj-secondary-btn" style={{ width: '100%' }} onClick={onToggleSound}>
            <span className="material-symbols-outlined" aria-hidden="true">
              {soundOn ? 'volume_up' : 'volume_off'}
            </span>
            <span>AUDIO: {soundOn ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            className="vj-secondary-btn"
            style={{ width: '100%', borderColor: 'var(--error)', color: 'var(--error)' }}
            onClick={onBackToMainMenu}
          >
            <span className="material-symbols-outlined" aria-hidden="true">home</span>
            <span>BACK TO MAIN MENU</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  selectedFontId: string;
  onSelectFont: (fontId: string) => void;
  soundOn: boolean;
  onToggleSound: () => void;
  onClose: () => void;
}

export function SettingsModal({
  selectedFontId,
  onSelectFont,
  soundOn,
  onToggleSound,
  onClose,
}: SettingsModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Game Settings">
      <div
        className="vj-panel modal-panel"
        style={{ maxWidth: 660 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h2 className="font-display" style={{ margin: 0, fontSize: 26, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="material-symbols-outlined" aria-hidden="true">settings</span>
              SETTINGS
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Customize audio and choose from {FONT_OPTIONS.length} fonts for gameplay, menus, and crew chat.
            </p>
          </div>
          <button type="button" className="vj-icon-btn" onClick={onClose} aria-label="Close Settings">
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>

        {/* Audio Toggle Row */}
        <div
          className="vj-panel-low"
          style={{
            padding: '12px 14px',
            marginBottom: 18,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div>
            <div className="font-label" style={{ fontSize: 12, color: 'var(--on-surface)' }}>
              SOUND EFFECTS
            </div>
            <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              Thruster chimes, timer ticks, and reveal audio
            </div>
          </div>
          <button
            type="button"
            className={soundOn ? 'vj-primary-btn' : 'vj-secondary-btn'}
            style={{ padding: '7px 14px', fontSize: 12 }}
            onClick={onToggleSound}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
              {soundOn ? 'volume_up' : 'volume_off'}
            </span>
            <span>{soundOn ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        {/* Font Picker */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
          <span className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
            INTERFACE FONT ({FONT_OPTIONS.length} STYLES)
          </span>
          {selectedFontId !== FONT_OPTIONS[0].id && (
            <button
              type="button"
              onClick={() => onSelectFont(FONT_OPTIONS[0].id)}
              className="font-label"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--secondary)',
                fontSize: 10,
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              RESET DEFAULT
            </button>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 10,
            maxHeight: '52vh',
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          {FONT_OPTIONS.map((font) => {
            const active = selectedFontId === font.id;
            return (
              <button
                key={font.id}
                type="button"
                onClick={() => onSelectFont(font.id)}
                className={active ? 'vj-panel-high' : 'vj-panel-low'}
                style={{
                  padding: '12px 14px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: active ? 'var(--primary)' : 'var(--outline-variant)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      fontFamily: font.display,
                      fontSize: font.id === 'press-start' ? 12 : 17,
                      fontWeight: 700,
                      color: active ? 'var(--primary)' : 'var(--on-surface)',
                    }}
                  >
                    {font.name}
                  </span>
                  <span
                    className="font-label"
                    style={{
                      fontSize: 9,
                      padding: '2px 6px',
                      borderRadius: 2,
                      background: active ? 'rgba(138, 235, 255, 0.16)' : 'var(--surface-lowest)',
                      border: `1px solid ${active ? 'var(--primary)' : 'var(--outline-variant)'}`,
                      color: active ? 'var(--primary)' : 'var(--outline)',
                    }}
                  >
                    {active ? 'ACTIVE ✓' : font.category.toUpperCase()}
                  </span>
                </div>
                <div
                  style={{
                    fontFamily: font.body,
                    fontSize: font.id === 'press-start' ? 10 : font.id === 'vt323' ? 16 : 12,
                    color: 'var(--on-surface-variant)',
                    lineHeight: 1.4,
                  }}
                >
                  {font.sample} — VOIDJUMP 1,000 LY
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
