/**
 * Vernier logo mark.
 *
 * Reads as a value taken off a graduated scale: a ruled baseline with an
 * orange index (▽) pointing to the aligned tick — the defining act of a
 * vernier instrument, and a nod to the "V". Orange = the precise reading.
 *
 * Theme-aware: badge border + graduations follow the ink tokens, so it holds
 * up on the light panel and the dark workspace. The solid-orange favicon
 * variant lives in `app/icon.svg` (kept in sync with the geometry below).
 */
export function VernierMark({
  size = 28,
  className,
  title = "Vernier",
  ink = "var(--ink)",
  sub = "var(--ink2)",
}: {
  size?: number;
  className?: string;
  title?: string;
  /** Badge border colour. Override on non-token surfaces (e.g. the dark ops UI). */
  ink?: string;
  /** Graduation-tick colour. */
  sub?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      role="img"
      aria-label={title}
      className={className}
      style={{ flex: "0 0 auto", display: "block" }}
    >
      {/* badge */}
      <rect
        x="1.6"
        y="1.6"
        width="28.8"
        height="28.8"
        rx="7"
        stroke={ink}
        strokeWidth="1.8"
      />
      {/* graduated scale — baseline + main-scale ticks */}
      <g
        stroke={sub}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 23.5 H26" />
        <path d="M7 23.5 V18.6 M11.5 23.5 V18.6 M20.5 23.5 V18.6 M25 23.5 V18.6" />
      </g>
      {/* the reading — vernier index pointing at its aligned graduation */}
      <g fill="#F25C05" stroke="#F25C05" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 23.5 V14.6" strokeWidth="2.4" fill="none" />
        <path d="M12.7 7.5 H19.3 L16 13 Z" />
      </g>
    </svg>
  );
}

export default VernierMark;
