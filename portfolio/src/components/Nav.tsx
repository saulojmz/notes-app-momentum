import { useEffect, useState } from 'react'
import { motion, useScroll } from 'motion/react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { NAV } from '../lib/links'
import { stateSpring } from '../lib/motion'
import { MOBILE, useMedia } from '../lib/useMedia'
import s from './Nav.module.css'

export function Nav() {
  const mobile = useMedia(MOBILE)
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const { scrollYProgress } = useScroll()
  const expanded = mobile && open

  useEffect(() => setOpen(false), [pathname, mobile])

  const links = (big: boolean) =>
    NAV.map((l) => (
      <NavLink key={l.to} to={l.to} className={`link pre ${big ? 't-h2' : 't-small'}`} onClick={() => setOpen(false)}>
        {l.label}
      </NavLink>
    ))

  return (
    <header className={s.bar}>
      <motion.nav
        className={s.nav}
        aria-label="Main"
        initial={false}
        animate={{ height: expanded ? '100dvh' : 'auto' }}
        transition={stateSpring}
      >
        <div className={s.top}>
          <Link to="/" className="link t-body pre" aria-current={pathname === '/' ? 'page' : undefined}>saulo.design</Link>
          {mobile && (
            <button className={s.toggle} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-menu">
              <span className="t-h3" style={{ color: open ? 'var(--fg)' : 'var(--fg-50)' }}>{open ? 'close' : 'menu'}</span>
              <span className={s.burger}>
                <motion.i initial={false} animate={open ? { rotate: 45, y: 7, backgroundColor: '#fff' } : { rotate: 0, y: 0, backgroundColor: 'rgba(255,255,255,0.5)' }} transition={stateSpring} />
                <motion.i initial={false} animate={open ? { rotate: -45, y: -5, backgroundColor: '#fff' } : { rotate: 0, y: 0, backgroundColor: 'rgba(255,255,255,0.5)' }} transition={stateSpring} />
              </span>
            </button>
          )}
        </div>
        {!mobile && <div className={s.links}>{links(false)}</div>}
        {expanded && (
          <motion.div id="mobile-menu" className={s.menu} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={stateSpring}>
            {links(true)}
          </motion.div>
        )}
      </motion.nav>
      <div className={s.progress}><motion.div style={{ scale: scrollYProgress }} /></div>
    </header>
  )
}
