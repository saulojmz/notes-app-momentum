import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Project } from '../content/projects'
import { stateSpring } from '../lib/motion'
import { ArrowForward } from './Icons'
import { Rise } from './Rise'
import { Tagline } from './Tagline'
import s from './SeeAlso.module.css'

const MotionLink = motion.create(Link)

/** Slim preview cards that link to other projects. */
export function SeeAlso({ projects }: { projects: Project[] }) {
  return (
    <Rise className={s.seeAlso}>
      <Tagline>see also</Tagline>
      {projects.map((p) => <Card key={p.slug} project={p} />)}
    </Rise>
  )
}

function Card({ project: p }: { project: Project }) {
  return (
    <MotionLink
      to={`/work/${p.slug}`}
      className={s.card}
      style={{ backgroundColor: p.color, color: p.textColor }}
      initial="rest"
      animate="rest"
      whileHover="hover"
    >
      <div className={s.thumb}><img src={p.cover} alt="" loading="lazy" /></div>
      <div className={s.info}>
        <div className={s.text}>
          <p className={`t-mono ${s.category}`}>{p.category}</p>
          <h3 className={`t-h3 ${s.title}`}>{p.title}</h3>
        </div>
        <motion.div
          className={s.arrow}
          variants={{ rest: { rotate: -45, opacity: 0.5 }, hover: { rotate: 0, opacity: 1 } }}
          transition={stateSpring}
        >
          <ArrowForward />
        </motion.div>
      </div>
    </MotionLink>
  )
}
