// The ProGym logo: 8-piece symmetric Olympic barbell + center shield on a 384×192 grid
// (brand green), and the lockup (mark, then "Pro" plus "Gym" in brand green). Brand colours,
// not the accent: the accent is the user's, the logo is not. Never mirrored in RTL.

const RECTS = [
  [64, 242, 384, 28],
  [64, 212, 24, 88],
  [96, 186, 30, 140],
  [134, 160, 42, 192],
  [236, 224, 40, 64],
  [336, 160, 42, 192],
  [386, 186, 30, 140],
  [424, 212, 24, 88],
]

/** The mark alone, `height` px high (width follows, 384:192). `color` only for a one-colour use. */
export function BrandMark({ height = 24, color = '#a3e635', className, style }) {
  return (
    <svg className={className} viewBox="64 160 384 192" width={height * 2} height={height}
      fill={color} aria-hidden="true" focusable="false" style={{ flex: 'none', ...style }}>
      {RECTS.map(([x, y, w, h]) => <rect key={x + '-' + y} x={x} y={y} width={w} height={h} />)}
    </svg>
  )
}

/**
 * The lockup at `size` px type: mark 1.07× the type high, a gap of 0.2×, the mark's middle at
 * 0.36× above the baseline. "Pro" follows the theme (index.css .brand-lockup).
 */
export default function BrandLogo({ size = 34, as: Tag = 'span', className = '', style }) {
  return (
    <Tag className={('brand-lockup ' + className).trim()} dir="ltr" style={{ fontSize: size, ...style }}>
      <svg className="brand-lockup-mark" viewBox="64 160 384 192" aria-hidden="true" focusable="false">
        {RECTS.map(([x, y, w, h]) => <rect key={x + '-' + y} x={x} y={y} width={w} height={h} />)}
      </svg>
      <span className="brand-lockup-open">Pro</span><span className="brand-lockup-gym">Gym</span>
    </Tag>
  )
}
