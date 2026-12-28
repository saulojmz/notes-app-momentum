import { motion } from 'motion/react'
import { PERSPECTIVE } from '../lib/motion'
import s from './PageGrid.module.css'

/** Fixed column lines behind every page. They slide up once, on first load. */
export function PageGrid() {
  return (
    <motion.div
      className={s.grid}
      aria-hidden="true"
      initial={{ opacity: 0.001, y: 1600 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1, ease: [0.12, 0.23, 0.5, 1] }}
      style={{ transformPerspective: PERSPECTIVE }}
    >
      {Array.from({ length: 9 }, (_, i) => <span key={i} />)}
    </motion.div>
  )
}
