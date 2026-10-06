/**
 * Abide's mark: an A whose left leg is a check (the design complies), flat on a
 * tile that inverts with the theme (light tile in dark mode, dark tile in light
 * mode). Same drawing as assets/brand/abide-icon.svg.
 */
export function AppIcon({ size = 22 }: { size?: number }) {
  const glyph = Math.round(size * 0.62);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center bg-brand text-fg-onbrand"
      style={{ width: size, height: size, borderRadius: size / 4 }}
    >
      <svg width={glyph} height={glyph} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="15" strokeLinejoin="miter" strokeMiterlimit="1.6">
        <path d="M9 58L27 83L47 13L88 88" />
      </svg>
    </span>
  );
}
