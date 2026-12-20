/**
 * Custom geometric PackGuard brand mark: a packaging carton-shield silhouette
 * with a folded top lid facet and a crisp verification checkmark.
 * Balanced across 20px, 32px, and 48px in both Light and Dark themes.
 */
export function BrandMark({ size = 32, className = '' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 rounded-[25%] ${className}`}
    >
      <rect width="32" height="32" rx="8" className="fill-accent" />
      <g className="text-accent-fg">
        <path
          d="M16 6L25 10.2V18.2C25 22.4 20.5 24.8 16 26.4C11.5 24.8 7 22.4 7 18.2V10.2L16 6Z"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M16 6L25 10.2L16 13.8L7 10.2L16 6Z"
          fill="currentColor"
          fillOpacity="0.22"
        />
        <path
          d="M7.6 10.5L16 14L24.4 10.5"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.55"
        />
        <path
          d="M11.8 19L14.7 21.8L20.6 15.8"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
