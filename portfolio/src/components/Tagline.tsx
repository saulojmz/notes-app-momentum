import type { CSSProperties } from 'react'
import s from './Tagline.module.css'

/** ".label ————" section marker. `color` tints both label and rule on case studies. */
export function Tagline({ children, color, lineColor }: { children: string; color?: string; lineColor?: string }) {
  return (
    <div className={s.tagline}>
      <p className="t-mono pre" style={color ? ({ color } as CSSProperties) : undefined}>{children}</p>
      <span className={s.line} style={lineColor ? { background: lineColor } : undefined} />
    </div>
  )
}
