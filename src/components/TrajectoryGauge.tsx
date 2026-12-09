import {
  COSMIC_ZONES,
  getCosmicZone,
  MAX_MISSION_LIGHT_YEARS,
} from '../engine/matcher';

interface TrajectoryGaugeProps {
  lightYears: number;
  points: number;
}

export function TrajectoryGauge({ lightYears, points }: TrajectoryGaugeProps) {
  const maxScale = Math.max(MAX_MISSION_LIGHT_YEARS, lightYears);
  const pct = Math.min(100, Math.max(0, (lightYears / maxScale) * 100));
  const currentZone = getCosmicZone(lightYears);

  return (
    <aside className="vj-panel" style={{ padding: 18 }} aria-label="Probe telemetry">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
          PROBE MK-IV TELEMETRY
        </span>
        <span className="font-label tabular-nums" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
          {points} PTS
        </span>
      </div>

      <div
        className="font-display tabular-nums"
        style={{
          fontSize: 34,
          fontWeight: 700,
          marginTop: 8,
          color: 'var(--on-surface)',
          lineHeight: 1.05,
        }}
      >
        {lightYears.toLocaleString()}{' '}
        <span className="font-label" style={{ fontSize: 13, color: 'var(--primary)' }}>
          LY
        </span>
      </div>

      <div className="font-label" style={{ fontSize: 12, color: 'var(--secondary)', marginTop: 4 }}>
        {currentZone.name.toUpperCase()}
      </div>
      <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
        {currentZone.description}
      </div>

      <div className="gauge-track-wrap">
        <div className="gauge-rail">
          <div className="gauge-fill" style={{ height: `${pct}%` }} />
          <div className="gauge-probe" style={{ bottom: `${pct}%` }}>
            <span className="material-symbols-outlined" style={{ fontSize: 16, color: 'var(--primary)' }} aria-hidden="true">
              rocket_launch
            </span>
          </div>
        </div>

        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column-reverse',
            justifyContent: 'space-between',
            fontSize: 11,
          }}
        >
          {COSMIC_ZONES.map((zone) => {
            const reached = lightYears >= zone.minLy;
            return (
              <div
                key={zone.name}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 6,
                  color: reached ? 'var(--on-surface)' : 'var(--outline)',
                  fontWeight: reached ? 700 : 400,
                }}
              >
                <span className="font-label" style={{ fontSize: 10 }}>
                  {zone.name.toUpperCase()}
                </span>
                <span className="tabular-nums" style={{ fontSize: 11 }}>
                  {zone.minLy.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
