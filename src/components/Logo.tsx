// CareBridge mark: a thick open "C" (the care team) holding a dot (the patient) in its gap.
// Drawn on a 32-unit grid; stroke is 1/6 of the icon. Keep public/favicon.svg in sync with MARK_PATHS.
export const LOGO_NAVY = '#0A2A5E'
export const LOGO_BLUE = '#2563EB'

// 280° arc centred at (15.5, 16), r = 11, opening 80° on the right, ends at ±40°.
const ARC = 'M23.93 8.93A11 11 0 1 0 23.93 23.07'

export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 32 32" fill="none"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}
      shapeRendering="geometricPrecision" style={{ flexShrink: 0 }}
    >
      <path d={ARC} stroke={LOGO_NAVY} strokeWidth={16 / 3} strokeLinecap="round" />
      <circle cx="27.5" cy="16" r="3" fill={LOGO_BLUE} />
    </svg>
  )
}

/** CareBridge logo. `size` is the icon height in px; the wordmark scales with it. */
export function Logo({ size = 28, iconOnly = false, className }: { size?: number; iconOnly?: boolean; className?: string }) {
  if (iconOnly) return <span className={className}><LogoMark size={size} title="CareBridge" /></span>
  return (
    <span className={`inline-flex items-center ${className ?? ''}`} style={{ gap: Math.round(size * 0.32) }} aria-label="CareBridge" role="img">
      <LogoMark size={size} />
      <span aria-hidden style={{ fontSize: Math.round(size * 0.64), fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1, fontFamily: 'var(--font-sans)' }}>
        <span style={{ color: LOGO_NAVY }}>Care</span><span style={{ color: LOGO_BLUE }}>Bridge</span>
      </span>
    </span>
  )
}
