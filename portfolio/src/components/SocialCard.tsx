import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { stateSpring } from '../lib/motion'
import { useMedia } from '../lib/useMedia'
import { Aim } from './Aim'
import s from './SocialCard.module.css'

type Props = { href: string; name: string; handle: string; icon: ReactNode }

/** Link to a social profile. On hover a white tile slides up behind the icon and the text brightens. */
export function SocialCard({ href, name, handle, icon }: Props) {
  // the stacked tablet layout leaves the text where it is
  const stacked = useMedia('(min-width: 810px) and (max-width: 1023.98px)')
  return (
    <motion.a
      href={href}
      target="_blank"
      rel="noopener"
      className={s.card}
      initial="rest"
      animate="rest"
      whileHover="hover"
    >
      <motion.span
        className={s.tile}
        variants={{ rest: { borderColor: 'rgba(255,255,255,0.25)' }, hover: { borderColor: 'rgba(255,255,255,0.5)' } }}
        transition={stateSpring}
      >
        <motion.span className={s.fill} variants={{ rest: { y: 60 }, hover: { y: 0 } }} transition={stateSpring} />
        <span className={s.icon}>{icon}</span>
      </motion.span>
      <span className={s.info}>
        <motion.span className={s.text} variants={{ rest: { x: 0 }, hover: { x: stacked ? 0 : 8 } }} transition={stateSpring}>
          <motion.span
            className="t-body"
            variants={{ rest: { color: 'rgba(255,255,255,0.5)' }, hover: { color: 'rgb(255,255,255)' } }}
            transition={stateSpring}
          >
            {name}
          </motion.span>
          <motion.span
            className="t-mono"
            variants={{ rest: { color: 'rgba(255,255,255,0.25)' }, hover: { color: 'rgba(255,255,255,0.5)' } }}
            transition={stateSpring}
          >
            {handle}
          </motion.span>
        </motion.span>
        <motion.span
          className={s.aim}
          variants={{ rest: { opacity: 0.5, rotate: 0 }, hover: { opacity: 1, rotate: 180 } }}
          transition={stateSpring}
        >
          <Aim />
        </motion.span>
      </span>
    </motion.a>
  )
}
