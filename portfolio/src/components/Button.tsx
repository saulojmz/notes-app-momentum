import { motion, type Transition } from 'motion/react'
import { Link } from 'react-router-dom'
import { ArrowForward } from './Icons'
import s from './Button.module.css'

const MotionLink = motion.create(Link)
const t: Transition = { duration: 0.1, ease: [0.5, 0, 0.88, 0.77] }

/** Outlined button. On hover a white fill slides up and the arrow straightens. */
export function Button({ to, children, newTab }: { to: string; children: string; newTab?: boolean }) {
  return (
    <MotionLink
      to={to}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noopener' : undefined}
      className={`${s.button} t-mono`}
      initial="rest"
      animate="rest"
      whileHover="hover"
      variants={{
        rest: { backgroundColor: 'rgba(0,0,0,0)', borderColor: 'rgba(255,255,255,0.5)', color: 'rgba(255,255,255,0.5)' },
        hover: { backgroundColor: 'rgb(22,22,24)', borderColor: 'rgb(255,255,255)', color: 'rgb(0,0,0)' },
      }}
      transition={t}
    >
      <motion.span
        className={s.fill}
        variants={{ rest: { y: '100%', backgroundColor: 'rgba(255,255,255,0)' }, hover: { y: '0%', backgroundColor: 'rgb(255,255,255)' } }}
        transition={t}
      />
      <span className={s.label}>{children}</span>
      <span className={s.icon}>
        <motion.span className={s.arrow} variants={{ rest: { rotate: -45 }, hover: { rotate: 0 } }} transition={t}>
          <ArrowForward />
        </motion.span>
      </span>
    </MotionLink>
  )
}
