/**
 * The BL mark of the logo (2026-11-30): the blue L draws a chart's axes, the B stands in front of it
 * with a thin cut-out gap, the whole slanted forward. The B takes the text colour, the L the accent,
 * so it follows the light and dark themes. Same shapes as the logo files (backtestlab-symbole-*.svg).
 */
const B_PATHS = ["M33,22 V91", "M33,29 H52 A13.75,13.75 0 0 1 52,56.5 H33", "M33,56.5 H56 A13.75,13.75 0 0 1 56,84 H33"];

export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="-0.1 6 89.6 85" className={className} aria-hidden="true" focusable="false">
      <defs>
        <mask id="logo-mark-cut" maskUnits="userSpaceOnUse" x="-100" y="-100" width="300" height="300">
          <rect x="-100" y="-100" width="300" height="300" fill="#fff" />
          {/* In the L's own (slanted) space, since the mask is drawn in the space of the element using it. */}
          <g fill="none" stroke="#000" strokeWidth="21" strokeLinejoin="miter">
            {B_PATHS.map((d) => (
              <path key={d} d={d} />
            ))}
            <rect x="21" y="75" width="10" height="18" fill="#000" stroke="none" />
          </g>
        </mask>
      </defs>
      <g transform="translate(9,0) skewX(-10)" fill="none" strokeLinejoin="miter">
        <path d="M14,6 V84 H94" className="text-accent" stroke="currentColor" strokeWidth="14" mask="url(#logo-mark-cut)" />
        <g stroke="currentColor" strokeWidth="14">
          {B_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </g>
    </svg>
  );
}
