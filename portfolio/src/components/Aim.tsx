import { useState } from 'react'
import { motion } from 'motion/react'
import { stateSpring } from '../lib/motion'
import s from './Aim.module.css'

/**
 * The crosshair on the right-hand grid line. Flips on hover.
 * Place it inside a `position: relative` parent; it pins to the bottom right by default.
 */
export function Aim({ className = '' }: { className?: string }) {
  const [flip, setFlip] = useState(false)
  return (
    <div
      className={`${s.aim} ${className}`}
      onMouseEnter={() => setFlip(true)}
      onMouseLeave={() => setFlip(false)}
      aria-hidden="true"
    >
      <div className={s.ring} />
      <motion.div className={s.line} animate={{ rotate: flip ? 180 : 0 }} transition={stateSpring} />
    </div>
  )
}
