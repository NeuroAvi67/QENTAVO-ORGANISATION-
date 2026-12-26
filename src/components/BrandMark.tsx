export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 shrink-0">
      <svg
        width="32"
        height="32"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="14" fill="#0D1424" />
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="13"
          stroke="#94A3B8"
          strokeOpacity="0.32"
          strokeWidth="1.5"
        />
        <path
          d="M32 13L48 22.25V40.75L32 50L16 40.75V22.25L32 13Z"
          stroke="#E2E8F0"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M32 21L41 26.2V36.6L32 41.8L23 36.6V26.2L32 21Z"
          stroke="#94A3B8"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path d="M34 34L44 44" stroke="#F8FAFC" strokeWidth="2.75" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap">
          QENTAVO
        </span>
      )}
    </div>
  );
}
