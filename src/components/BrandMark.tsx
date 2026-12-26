export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 shrink-0 select-none">
      <svg
        width="34"
        height="34"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="qBrandBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#121D35" />
            <stop offset="100%" stopColor="#070C17" />
          </linearGradient>
          <linearGradient id="qBrandAccent" x1="16" y1="13" x2="48" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="65%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="url(#qBrandBg)" />
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="13"
          stroke="#94A3B8"
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
        <path
          d="M32 13L48 22.25V40.75L32 50L16 40.75V22.25L32 13Z"
          stroke="url(#qBrandAccent)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M32 21L41 26.2V36.6L32 41.8L23 36.6V26.2L32 21Z"
          stroke="#60A5FA"
          strokeOpacity="0.65"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="M34 34L44 44" stroke="#60A5FA" strokeWidth="2.75" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap">
          QENTAVO
        </span>
      )}
    </div>
  );
}
