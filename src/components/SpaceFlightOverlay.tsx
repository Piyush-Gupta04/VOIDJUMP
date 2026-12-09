import { useEffect, useRef, useState } from 'react';
import { MAX_MISSION_LIGHT_YEARS } from '../engine/matcher';
import { Spaceship2D } from './Spaceship2D';

export function useAnimatedFlightTelemetry(targetLy: number, targetPoints: number) {
  const [displayLy, setDisplayLy] = useState(targetLy);
  const [displayPoints, setDisplayPoints] = useState(targetPoints);
  const [warping, setWarping] = useState(false);
  const [lastGainLy, setLastGainLy] = useState(0);

  const currentLyRef = useRef(targetLy);
  const currentPtsRef = useRef(targetPoints);

  useEffect(() => {
    const startLy = currentLyRef.current;
    const startPts = currentPtsRef.current;
    const deltaLy = targetLy - startLy;
    const deltaPts = targetPoints - startPts;

    if (deltaLy === 0 && deltaPts === 0) return;

    if (deltaLy > 0) {
      setWarping(true);
      setLastGainLy(deltaLy);
    }

    const durationMs = deltaLy > 0 ? 1250 : 350;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextLy = Math.round(startLy + deltaLy * eased);
      const nextPts = Math.round(startPts + deltaPts * eased);

      currentLyRef.current = nextLy;
      currentPtsRef.current = nextPts;
      setDisplayLy(nextLy);
      setDisplayPoints(nextPts);

      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        currentLyRef.current = targetLy;
        currentPtsRef.current = targetPoints;
        setDisplayLy(targetLy);
        setDisplayPoints(targetPoints);
        if (deltaLy > 0) {
          window.setTimeout(() => setWarping(false), 350);
        }
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [targetLy, targetPoints]);

  return { displayLy, displayPoints, warping, lastGainLy };
}

interface SpaceFlightOverlayProps {
  displayLy: number;
  warping: boolean;
  lastGainLy: number;
  damaged?: boolean;
  pilotLabel: string;
  originLabel?: string;
  maxScaleLy?: number;
}

export function SpaceFlightOverlay({
  displayLy,
  warping,
  lastGainLy,
  damaged = false,
  pilotLabel,
  originLabel = 'EARTH • 0 LY',
  maxScaleLy = MAX_MISSION_LIGHT_YEARS,
}: SpaceFlightOverlayProps) {
  const safeMax = Math.max(MAX_MISSION_LIGHT_YEARS, maxScaleLy);
  const ratio = Math.max(0, Math.min(1, displayLy / safeMax));
  const shipPercent = ratio * 100;
  const divisionStep = safeMax <= 9000 ? 100 : 200;
  const totalDivisions = Math.floor(safeMax / divisionStep);
  const activeDivision = Math.floor(displayLy / divisionStep) * divisionStep;

  return (
    <>
      {/* Left Flight Corridor: 2D Spaceship Ascending from Earth */}
      <div className="hud-probe-layer" aria-hidden="true">
        <span className="animate-twinkle" style={{ position: 'absolute', top: '18%', left: '12%', width: 6, height: 6, background: 'var(--primary)', borderRadius: 2 }} />
        <span className="animate-twinkle" style={{ position: 'absolute', top: '32%', left: '22%', width: 4, height: 4, background: 'var(--secondary)', borderRadius: 2, animationDelay: '0.8s' }} />
        <span className="animate-twinkle" style={{ position: 'absolute', top: '24%', right: '18%', width: 6, height: 6, background: 'var(--primary)', borderRadius: 2, animationDelay: '1.4s' }} />
        <span className="animate-drift" style={{ position: 'absolute', top: '44%', left: '17%', width: 8, height: 8, background: 'var(--outline)', borderRadius: 2 }} />

        {/* Vertical Flight Track from Earth (15% bottom to 17% top) */}
        <div
          style={{
            position: 'absolute',
            left: '8%',
            bottom: '16%',
            top: '16%',
            width: 80,
            transform: 'translateX(-50%)',
          }}
        >
          {/* Faint dashed trajectory rail */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: 0,
              bottom: 0,
              width: 2,
              transform: 'translateX(-50%)',
              background: 'repeating-linear-gradient(to top, rgba(60, 73, 76, 0.7) 0px, rgba(60, 73, 76, 0.7) 4px, transparent 4px, transparent 10px)',
            }}
          />

          {/* Glowing traveled path */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 0,
              width: warping ? 4 : 2,
              height: `${shipPercent}%`,
              transform: 'translateX(-50%)',
              background: damaged
                ? 'var(--error)'
                : warping
                  ? 'linear-gradient(to top, rgba(255, 185, 95, 0.4), #8AEBFF)'
                  : 'linear-gradient(to top, rgba(138, 235, 255, 0.25), #8AEBFF)',
              boxShadow: warping ? '0 0 12px rgba(138, 235, 255, 0.8)' : 'none',
            }}
          />

          {/* Speed streaks during travel */}
          {warping && (
            <div
              style={{
                position: 'absolute',
                left: '50%',
                bottom: `calc(${shipPercent}% - 44px)`,
                transform: 'translateX(-50%)',
                width: 44,
                height: 44,
                pointerEvents: 'none',
              }}
            >
              <span className="warp-streak" style={{ left: 4, animationDelay: '0ms' }} />
              <span className="warp-streak" style={{ left: 20, animationDelay: '90ms' }} />
              <span className="warp-streak" style={{ left: 36, animationDelay: '45ms' }} />
            </div>
          )}

          {/* Free-floating 2D Spaceship (No Box!) */}
          <div
            className={warping ? '' : 'animate-probe'}
            style={{
              position: 'absolute',
              left: '50%',
              bottom: `${shipPercent}%`,
              transform: 'translate(-50%, 35%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
            }}
          >
            {warping && lastGainLy > 0 && (
              <span
                className="font-label tabular-nums"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--secondary)',
                  background: 'rgba(8, 13, 29, 0.92)',
                  padding: '2px 7px',
                  borderRadius: 2,
                  border: '1px solid var(--secondary)',
                  whiteSpace: 'nowrap',
                }}
              >
                +{lastGainLy.toLocaleString()} LY ▲
              </span>
            )}

            <Spaceship2D warping={warping} damaged={damaged} size={62} />

            <span
              className="font-label"
              style={{
                fontSize: 10,
                color: damaged ? 'var(--error)' : 'var(--primary)',
                background: 'rgba(8, 13, 29, 0.88)',
                padding: '2px 6px',
                borderRadius: 2,
                border: `1px solid ${damaged ? 'var(--error)' : 'rgba(138, 235, 255, 0.45)'}`,
                whiteSpace: 'nowrap',
              }}
            >
              {damaged ? 'HULL BREACH' : pilotLabel}
            </span>
          </div>
        </div>

        {/* Earth Origin Marker */}
        <div
          style={{
            position: 'absolute',
            left: '8%',
            bottom: '10%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '9999px', background: 'var(--primary)', border: '1px solid var(--primary-container)' }} />
          <span
            className="font-label"
            style={{
              fontSize: 10,
              color: 'var(--on-surface-variant)',
              background: 'rgba(8, 13, 29, 0.9)',
              padding: '2px 6px',
              borderRadius: 2,
              border: '1px solid var(--outline-variant)',
            }}
          >
            {originLabel}
          </span>
        </div>
      </div>

      {/* Right-Edge Vertical Cosmic Ruler — 100 LY Divisions */}
      <aside aria-label="Cosmic depth ruler in 100 light-year divisions" className="hud-ruler">
        <div
          className="font-label"
          style={{
            fontSize: 9,
            color: 'var(--outline)',
            marginBottom: 4,
            letterSpacing: '0.06em',
          }}
        >
          {divisionStep} LY / DIV
        </div>

        <div
          style={{
            position: 'relative',
            flex: 1,
            width: 140,
            display: 'flex',
            flexDirection: 'column-reverse',
            justifyContent: 'space-between',
          }}
        >
          {Array.from({ length: totalDivisions + 1 }).map((_, stepIdx) => {
            const ly = stepIdx * divisionStep;
            const labelStep = safeMax <= 8000 ? 1000 : 2000;
            const isMajor = ly % labelStep === 0;
            const isHalf = !isMajor && ly % 500 === 0;
            const reached = displayLy >= ly;
            const isCurrentDiv = activeDivision === ly;

            return (
              <div
                key={ly}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: 6,
                  height: 2,
                }}
              >
                {isMajor && (
                  <span
                    className="font-label tabular-nums"
                    style={{
                      fontSize: 10,
                      color: reached ? 'var(--primary)' : 'var(--outline)',
                      fontWeight: reached ? 700 : 400,
                      lineHeight: 1,
                    }}
                  >
                    {ly === 0 ? '0 LY' : `${ly.toLocaleString()} LY`}
                  </span>
                )}
                <span
                  style={{
                    width: isMajor ? 14 : isHalf ? 9 : 5,
                    height: isMajor || isCurrentDiv ? 2 : 1,
                    background: isCurrentDiv
                      ? 'var(--secondary)'
                      : reached
                        ? 'var(--primary)'
                        : 'var(--outline-variant)',
                    opacity: isMajor ? 1 : reached ? 0.9 : 0.55,
                  }}
                />
              </div>
            );
          })}

          {/* Live YOU marker sliding along the 100 LY divisions */}
          <div
            style={{
              position: 'absolute',
              right: 0,
              bottom: `${shipPercent}%`,
              transform: 'translateY(50%)',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              zIndex: 5,
            }}
          >
            <span
              className="font-label tabular-nums"
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: warping ? 'var(--on-secondary)' : 'var(--secondary)',
                background: warping ? 'var(--secondary)' : 'var(--surface-lowest)',
                padding: '2px 6px',
                borderRadius: 2,
                border: '1px solid var(--secondary)',
                whiteSpace: 'nowrap',
              }}
            >
              YOU • {displayLy.toLocaleString()} LY
            </span>
            <span style={{ width: 18, height: 2, background: 'var(--secondary)' }} />
          </div>
        </div>
      </aside>
    </>
  );
}
