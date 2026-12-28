import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Project } from '../content/projects'
import { cardHover } from '../lib/motion'
import { ArrowForward } from './Icons'
import s from './ProjectCard.module.css'

const MotionLink = motion.create(Link)

/**
 * Full-height project card on the home page. Fills its parent.
 * `lead` tightens the padding on laptop and tablet; the original only does that for the first card.
 */
export function ProjectCard({ project: p, lead }: { project: Project; lead?: boolean }) {
  return (
    <MotionLink
      to={`/work/${p.slug}`}
      className={`${s.card} ${lead ? s.lead : ''}`}
      style={{ backgroundColor: p.color, color: p.textColor }}
      initial="rest"
      animate="rest"
      whileHover="hover"
    >
      <span className={s.meta}><span>{p.year}</span><span>{p.category}</span></span>
      <span className={s.rule} style={{ backgroundColor: p.textColor }} />
      <span className={s.heading}>
        <h2 className={s.title}>{p.title}</h2>
        <motion.span className={s.arrow} variants={{ rest: { rotate: 0 }, hover: { rotate: -45 } }} transition={cardHover}>
          <ArrowForward />
        </motion.span>
      </span>
      <span className={s.image}><img src={p.cover} alt="" /></span>
    </MotionLink>
  )
}
