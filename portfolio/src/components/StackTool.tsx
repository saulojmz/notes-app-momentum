import { motion } from 'motion/react'
import type { Tool } from '../content/about'
import { stateSpring } from '../lib/motion'
import { MOBILE, useMedia } from '../lib/useMedia'
import { Aim } from './Aim'
import { Grain } from './Grain'
import s from './StackTool.module.css'

/** App icon with its name. Grey and dimmed until hovered; the mobile layout has no hover state. */
export function StackTool({ tool }: { tool: Tool }) {
  const mobile = useMedia(MOBILE)
  return (
    <motion.li className={s.tool} initial="rest" animate="rest" whileHover={mobile ? undefined : 'hover'}>
      <motion.div
        className={s.icon}
        variants={{ rest: { opacity: 0.5, filter: 'grayscale(1)' }, hover: { opacity: 1, filter: 'grayscale(0)' } }}
        transition={stateSpring}
      >
        <img src={tool.icon} alt="" />
        <Grain opacity={0.05} />
      </motion.div>
      <div className={s.info}>
        <div className={s.names}>
          <p className="t-body">{tool.name}</p>
          <p className="t-mono">{tool.category}</p>
        </div>
        <motion.div className={s.aim} variants={{ rest: { rotate: 0 }, hover: { rotate: 180 } }} transition={stateSpring}>
          <Aim />
        </motion.div>
      </div>
    </motion.li>
  )
}
