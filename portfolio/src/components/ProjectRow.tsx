import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Project } from '../content/projects'
import { cardHover } from '../lib/motion'
import { Aim } from './Aim'
import { ArrowForward } from './Icons'
import s from './ProjectRow.module.css'

const MotionLink = motion.create(Link)

/** One project on the index: cover card, then its summary in the last grid column, tinted with the project color. */
export function ProjectRow({ project: p }: { project: Project }) {
  return (
    <article className={s.row}>
      <MotionLink to={`/work/${p.slug}`} className={s.link} initial="rest" animate="rest" whileHover="hover">
        <div className={s.card} style={{ backgroundColor: p.color, color: p.textColor }}>
          <div className={`t-mono ${s.meta}`}><span>{p.year}</span><span>{p.category}</span></div>
          <div className={s.rule} />
          <div className={s.heading}>
            <h2 className={`t-h2 ${s.title}`}>{p.title}</h2>
            <motion.div className={s.arrow} variants={{ rest: { rotate: 0 }, hover: { rotate: -45 } }} transition={cardHover}>
              <ArrowForward />
            </motion.div>
          </div>
          <div className={s.cover}><img src={p.cover} alt="" /></div>
        </div>
      </MotionLink>
      <div className={s.aside}>
        <p className={`t-mono ${s.summary}`} style={{ color: p.color }}>{p.summary}</p>
        <Aim />
      </div>
    </article>
  )
}
