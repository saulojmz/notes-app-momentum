import { useRef } from 'react'
import { motion, useScroll, useTransform } from 'motion/react'
import { Aim } from '../components/Aim'
import { ButtonRow } from '../components/ButtonRow'
import { Cta } from '../components/Cta'
import { Grain } from '../components/Grain'
import { HeadingCycler } from '../components/HeadingCycler'
import { ProjectCard } from '../components/ProjectCard'
import { Rise } from '../components/Rise'
import { Tagline } from '../components/Tagline'
import { projects, type Project } from '../content/projects'
import { hoverSpring, PERSPECTIVE } from '../lib/motion'
import { TABLET_DOWN, useMedia } from '../lib/useMedia'
import { usePageTitle } from '../lib/usePageTitle'
import s from './Home.module.css'

const PHRASES = [
  'bridging the gap between the physical and digital',
  'shipping anti-doomscrolling tools',
  'creating international Ed-Tech solutions',
  'and much more!',
]

/** The original stack is laid out for five cards; unused slots keep their spacing. */
const SLOTS = 5

function StackedCard({ project, index }: { project?: Project; index: number }) {
  const trigger = useRef<HTMLDivElement>(null)
  const flat = useMedia(TABLET_DOWN)
  // each card starts receding when its trigger reaches the top, and they all finish together
  const { scrollYProgress } = useScroll({ target: trigger, offset: ['start start', 'end start'] })
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.9])
  const y = useTransform(scrollYProgress, [0, 1], [0, -320])
  return (
    <>
      <div
        ref={trigger}
        className={s.trigger}
        style={index === 0 ? { inset: '0 auto 0 0' } : { height: `${100 - index * 20}%`, bottom: 61 }}
        aria-hidden="true"
      />
      <motion.div className={s.slot} style={flat ? undefined : { scale, y, transformPerspective: PERSPECTIVE }}>
        {project && <div className={s.card}><ProjectCard project={project} lead={index === 0} /></div>}
      </motion.div>
    </>
  )
}

function AboutPhoto() {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] })
  const scale = useTransform(scrollYProgress, [0, 1], [0.7, 1])
  const y = useTransform(scrollYProgress, [0, 1], [-300, 0])
  return (
    <motion.div ref={ref} className={s.photo} style={{ opacity: scrollYProgress, scale, y, transformPerspective: PERSPECTIVE }}>
      <img src="/media/home/saulo-suit.png" alt="Saulo in a navy suit, standing on a city bus at night" />
      <Grain opacity={0.08} />
    </motion.div>
  )
}

export default function Home() {
  usePageTitle("Saulo's Portfolio")
  return (
    <>
      <div className={s.sketchWrap}>
        <motion.img
          src="/media/home/hero-sketch.png"
          alt="Chalk sketch of Saulo in sunglasses holding a smiling book titled Design Work"
          style={{ rotate: 20 }}
          whileHover={{ rotate: -7, scale: 1.7 }}
          transition={hoverSpring}
        />
      </div>

      <Rise className={s.hero}>
        <div className={s.meta}>
          <p className={`t-body ${s.hey}`}>Hey, I'm Saulo</p>
          <span className={s.live}>
            <motion.i animate={{ opacity: [1, 0] }} transition={{ duration: 1, ease: 'linear', repeat: Infinity }} />
          </span>
          <p className="t-mono pre">available for new projects</p>
        </div>
        <div className={s.headingRow}>
          <h1 className={`t-h1 ${s.heading}`}>
            <span className={s.role}>a Product Designer</span>
            <HeadingCycler phrases={PHRASES} />
          </h1>
          <Aim className={s.heroAim} />
        </div>
      </Rise>

      <Rise className={s.projects}>
        {Array.from({ length: Math.max(SLOTS, projects.length) }, (_, i) => (
          <StackedCard key={i} index={i} project={projects[i]} />
        ))}
      </Rise>

      <section className={s.about}>
        <div className={s.aboutRow}>
          <div className={s.aboutText}>
            <Tagline>.about</Tagline>
            <h3 className="t-h3 pre-wrap">
              {'I design digital products that empower people to navigate real-world challenges. My design purpose is to enhance the experiences, moments, and goals that people value the most.  Great solutions start with meaningful problems!'}
            </h3>
          </div>
          <div className={s.aboutGap} />
          <AboutPhoto />
        </div>
        <ButtonRow to="/about" label="about me" />
      </section>

      <section className={s.notes}>
        <Tagline>.three latest notes</Tagline>
        <div />
        <ButtonRow to="/blog" label="visit blog" />
      </section>

      <Cta />
    </>
  )
}
