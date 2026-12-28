import { useRef } from 'react'
import { motion, useScroll, useSpring, useTransform } from 'motion/react'
import { Link, NavLink } from 'react-router-dom'
import { LINKEDIN, NAV } from '../lib/links'
import { LinkedIn } from './Icons'
import s from './Footer.module.css'

export function Footer() {
  const ref = useRef<HTMLDivElement>(null)
  // drops in from 120px above as the footer row crosses the bottom of the viewport
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] })
  const p = useSpring(scrollYProgress, { stiffness: 500, damping: 60, mass: 1 })
  const y = useTransform(p, [0, 1], [-120, 0])
  const opacity = useTransform(p, [0, 1], [0, 1])

  return (
    <footer className={s.footer}>
      <div ref={ref} className={s.track}>
        <motion.div className={s.row} style={{ y, opacity }}>
          <p className={`t-body ${s.name}`}><Link to="/" className="link">saulo.design</Link></p>
          <div className={s.links}>
            {NAV.map((l) => <NavLink key={l.to} to={l.to} className="link t-small pre">{l.label}</NavLink>)}
          </div>
          <div className={s.socials}>
            <a href={LINKEDIN} target="_blank" rel="noopener" aria-label="LinkedIn"><LinkedIn /></a>
          </div>
        </motion.div>
      </div>
    </footer>
  )
}
