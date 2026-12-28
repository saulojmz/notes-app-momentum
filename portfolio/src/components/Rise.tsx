import { motion, type HTMLMotionProps } from 'motion/react'
import { PERSPECTIVE, riseSpring } from '../lib/motion'

/** Page-load reveal: fades up 150px on a spring. Plays every time a page mounts. */
export function Rise({ style, ...props }: HTMLMotionProps<'div'>) {
  return (
    <motion.div
      initial={{ opacity: 0.001, y: 150 }}
      animate={{ opacity: 1, y: 0 }}
      transition={riseSpring}
      style={{ transformPerspective: PERSPECTIVE, ...style }}
      {...props}
    />
  )
}
