import React from 'react';

export const BrandEmblem: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => {
  const uid = React.useId().replace(/:/g, '');
  const outerGradId = `gi-outer-${uid}`;
  const innerGradId = `gi-inner-${uid}`;
  const dotGradId = `gi-dot-${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={outerGradId} x1="12" y1="14" x2="88" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A6E6FD" />
          <stop offset="50%" stopColor="#6DC8F6" />
          <stop offset="100%" stopColor="#4CA6EA" />
        </linearGradient>
        <linearGradient id={innerGradId} x1="18" y1="16" x2="82" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2C49A8" />
          <stop offset="55%" stopColor="#22378B" />
          <stop offset="100%" stopColor="#1B2B72" />
        </linearGradient>
        <radialGradient id={dotGradId} cx="38%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#9CE2FD" />
          <stop offset="100%" stopColor="#63BEF5" />
        </radialGradient>
      </defs>

      {/* Outer light sky-blue organic offset ring/crescent */}
      <ellipse
        cx="48.5"
        cy="51.2"
        rx="44.5"
        ry="42"
        transform="rotate(-14 48.5 51.2)"
        fill={`url(#${outerGradId})`}
      />

      {/* Main deep royal-blue circular badge */}
      <ellipse
        cx="50.5"
        cy="49.5"
        rx="39.5"
        ry="38.8"
        transform="rotate(-10 50.5 49.5)"
        fill={`url(#${innerGradId})`}
      />

      {/* Stylized white "G" curving smoothly into inner upward bar */}
      <path
        d="M58.8 21.8C54.3 18.6 48.7 16.8 42.7 16.8C28.4 16.8 18.2 27.7 18.2 41.2C18.2 54.8 28.4 65.4 42.7 65.4C46.5 65.4 50.1 64.5 53.2 62.9V41.6H47.6V58.4C46.1 59.1 44.4 59.5 42.7 59.5C32.0 59.5 24.4 51.4 24.4 41.2C24.4 31.1 32.0 22.8 42.7 22.8C49.0 22.8 54.4 25.6 58.8 30.8V21.8Z"
        fill="#FFFFFF"
      />

      {/* White vertical "i" stem aligned beside the G bar */}
      <rect x="54.6" y="41.6" width="5.8" height="41.4" rx="0.4" fill="#FFFFFF" />

      {/* Sky-blue dot above the "i" nestled under the G arch */}
      <circle cx="54.3" cy="35.3" r="4.1" fill={`url(#${dotGradId})`} />
    </svg>
  );
};

export const HvacSchematicArt: React.FC = () => (
  <div className="relative w-full h-full bg-[#0F172A] text-slate-100 overflow-hidden flex flex-col justify-between p-10">
    {/* Precision architectural blueprint grid */}
    <svg
      className="absolute inset-0 w-full h-full opacity-[0.09] pointer-events-none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern id="hvac-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#94A3B8" strokeWidth="0.75" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hvac-grid)" />
    </svg>

    {/* Top architectural label */}
    <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 font-mono">
      <span>Thermal Field Operations</span>
      <span>ISO Field Documentation</span>
    </div>

    {/* Central HVAC Chiller & Refrigeration Cycle Technical Schematic */}
    <div className="relative z-10 my-8 flex items-center justify-center">
      <svg
        viewBox="0 0 460 280"
        className="w-full max-w-md h-auto"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="HVAC refrigeration loop schematic showing compressor, condenser, expansion valve, and evaporator air handling unit"
      >
        {/* Outer frame */}
        <rect x="12" y="12" width="436" height="256" rx="10" stroke="#334155" strokeWidth="1.2" fill="#1E293B" fillOpacity="0.45" />

        {/* High-pressure discharge line (warm amber) */}
        <path d="M136 86 H298 V116" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <polygon points="222,86 212,81 212,91" fill="#F59E0B" />

        {/* Liquid line to expansion valve */}
        <path d="M358 148 V206 H254" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <polygon points="310,206 320,201 320,211" fill="#38BDF8" />

        {/* Low-pressure suction line (cooling blue) */}
        <path d="M214 206 H96 V132" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <polygon points="96,164 91,174 101,174" fill="#60A5FA" />

        {/* Compressor block */}
        <rect x="52" y="64" width="84" height="68" rx="6" fill="#0F172A" stroke="#64748B" strokeWidth="1.5" />
        <circle cx="94" cy="96" r="16" stroke="#93C5FD" strokeWidth="1.6" />
        <path d="M84 96 H104 M94 86 V106" stroke="#93C5FD" strokeWidth="1.4" />
        <text x="94" y="124" textAnchor="middle" fill="#CBD5E1" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">COMPRESSOR</text>

        {/* Condenser coil block */}
        <rect x="298" y="64" width="110" height="84" rx="6" fill="#0F172A" stroke="#64748B" strokeWidth="1.5" />
        <path d="M316 84 H390 M316 96 H390 M316 108 H390 M316 120 H390" stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" />
        <text x="353" y="138" textAnchor="middle" fill="#CBD5E1" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">CONDENSER</text>

        {/* Expansion valve */}
        <polygon points="214,194 234,206 214,218" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.6" />
        <polygon points="254,194 234,206 254,218" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.6" />
        <text x="234" y="236" textAnchor="middle" fill="#94A3B8" fontSize="9" fontFamily="IBM Plex Mono, monospace">TXV VALVE</text>

        {/* Evaporator / AHU coil telemetry callout */}
        <rect x="164" y="114" width="108" height="58" rx="6" fill="#0B5CAD" fillOpacity="0.22" stroke="#38BDF8" strokeWidth="1.2" />
        <text x="218" y="136" textAnchor="middle" fill="#E0F2FE" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">DELTA-T TARGET</text>
        <text x="218" y="156" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="600" fontFamily="IBM Plex Mono, monospace">8.0 – 14.0 °C</text>

        {/* Subtle pressure ticks */}
        <text x="150" y="76" fill="#FCD34D" fontSize="9" fontFamily="IBM Plex Mono, monospace">DISCHARGE PSI</text>
        <text x="110" y="196" fill="#93C5FD" fontSize="9" fontFamily="IBM Plex Mono, monospace">SUCTION PSI</text>
      </svg>
    </div>

    {/* Bottom concrete workflow summary */}
    <div className="relative z-10 space-y-4 border-t border-slate-800 pt-6">
      <p className="text-sm text-slate-300 leading-relaxed">
        Standardized online field service reporting for VRV/VRF, Chillers, Ductable Units, AHUs, and Cold Rooms.
      </p>
      <div className="grid grid-cols-3 gap-4 text-xs">
        <div>
          <p className="font-mono text-white font-medium tabular-nums">Auto ΔT</p>
          <p className="text-slate-400 mt-0.5">Live thermal check</p>
        </div>
        <div>
          <p className="font-mono text-white font-medium">Digital Sign-off</p>
          <p className="text-slate-400 mt-0.5">Client &amp; engineer</p>
        </div>
        <div>
          <p className="font-mono text-white font-medium">A4 Print / PDF</p>
          <p className="text-slate-400 mt-0.5">Instant dispatch</p>
        </div>
      </div>
    </div>
  </div>
);
