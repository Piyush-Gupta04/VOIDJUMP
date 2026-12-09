interface Spaceship2DProps {
  warping?: boolean;
  damaged?: boolean;
  size?: number;
}

export function Spaceship2D({
  warping = false,
  damaged = false,
  size = 68,
}: Spaceship2DProps) {
  const height = Math.round(size * 1.35);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 32 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="crispEdges"
      style={{
        display: 'block',
        filter: damaged
          ? 'drop-shadow(0 0 8px rgba(255, 180, 171, 0.55))'
          : warping
            ? 'drop-shadow(0 0 14px rgba(138, 235, 255, 0.75))'
            : 'drop-shadow(0 0 8px rgba(138, 235, 255, 0.35))',
      }}
      aria-hidden="true"
    >
      {/* Nosecone */}
      <rect x="15" y="1" width="2" height="3" fill="#DEE1F9" />
      <rect x="14" y="4" width="4" height="3" fill="#DEE1F9" />
      <rect x="13" y="7" width="6" height="3" fill="#BBC9CD" />

      {/* Upper Fuselage */}
      <rect x="12" y="10" width="8" height="4" fill="#DEE1F9" />
      <rect x="14" y="10" width="4" height="2" fill="#8AEBFF" />

      {/* Cockpit Canopy */}
      <rect x="13" y="12" width="6" height="5" fill={damaged ? '#93000A' : '#22D3EE'} />
      <rect x="14" y="13" width="4" height="3" fill={damaged ? '#FFB4AB' : '#8AEBFF'} />
      <rect x="14" y="13" width="2" height="1" fill="#FFFFFF" />

      {/* Main Hull & Side Intakes */}
      <rect x="11" y="14" width="2" height="10" fill="#859397" />
      <rect x="19" y="14" width="2" height="10" fill="#859397" />
      <rect x="13" y="17" width="6" height="9" fill="#2F3446" />
      <rect x="14" y="18" width="4" height="7" fill="#DEE1F9" />
      <rect x="15" y="19" width="2" height="4" fill="#FFB95F" />

      {/* Swept 2D Delta Wings */}
      <rect x="9" y="18" width="2" height="8" fill="#BBC9CD" />
      <rect x="21" y="18" width="2" height="8" fill="#BBC9CD" />
      <rect x="7" y="20" width="2" height="7" fill="#859397" />
      <rect x="23" y="20" width="2" height="7" fill="#859397" />
      <rect x="5" y="22" width="2" height="6" fill="#2F3446" />
      <rect x="25" y="22" width="2" height="6" fill="#2F3446" />
      <rect x="3" y="24" width="2" height="4" fill="#FFB95F" />
      <rect x="27" y="24" width="2" height="4" fill="#FFB95F" />

      {/* Wing Tip Cannons / Stabilizers */}
      <rect x="4" y="21" width="1" height="3" fill="#8AEBFF" />
      <rect x="27" y="21" width="1" height="3" fill="#8AEBFF" />

      {/* Rear Engine Housing & Twin Thruster Nozzles */}
      <rect x="10" y="26" width="12" height="3" fill="#1A1F30" />
      <rect x="11" y="29" width="4" height="2" fill="#3C494C" />
      <rect x="17" y="29" width="4" height="2" fill="#3C494C" />
      <rect x="12" y="28" width="2" height="1" fill="#8AEBFF" />
      <rect x="18" y="28" width="2" height="1" fill="#8AEBFF" />

      {/* Exhaust Plume (idle vs warp boost) */}
      {!damaged && (
        <g className={warping ? 'thruster-warp' : 'thruster-idle'}>
          <rect x="12" y="31" width="2" height={warping ? '7' : '4'} fill="#FFB95F" />
          <rect x="18" y="31" width="2" height={warping ? '7' : '4'} fill="#FFB95F" />
          <rect x="12" y="31" width="2" height={warping ? '4' : '2'} fill="#8AEBFF" />
          <rect x="18" y="31" width="2" height={warping ? '4' : '2'} fill="#8AEBFF" />
          {warping && (
            <>
              <rect x="12" y="38" width="2" height="4" fill="#FFD6A3" />
              <rect x="18" y="38" width="2" height="4" fill="#FFD6A3" />
              <rect x="15" y="32" width="2" height="8" fill="#8AEBFF" opacity="0.85" />
            </>
          )}
        </g>
      )}
    </svg>
  );
}
