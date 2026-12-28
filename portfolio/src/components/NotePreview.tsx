import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Note } from '../content/notes'
import { stateSpring } from '../lib/motion'
import { MOBILE, useMedia } from '../lib/useMedia'
import { Aim } from './Aim'
import { Grain } from './Grain'
import s from './NotePreview.module.css'

const MotionLink = motion.create(Link)

/** `note.date` is an ISO date, shown as "Apr 8, 2022". */
const formatDate = (date: string) => new Date(date).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })

/**
 * Link to a note. `latest` is the large version with the image on top; the rest sit in a row.
 * On phones both collapse to a square image over the text, without hover.
 */
export function NotePreview({ note, latest }: { note: Note & { image?: string }; latest?: boolean }) {
  const mobile = useMedia(MOBILE)
  return (
    <MotionLink
      to={`/blog/${note.slug}`}
      className={`${s.preview} ${latest ? s.latest : s.row}`}
      initial="rest"
      animate="rest"
      whileHover={mobile ? undefined : 'hover'}
    >
      <div className={s.top}>
        <div className={s.frame}>
          <motion.div className={s.image} variants={latest ? { rest: { scale: 1 }, hover: { scale: 1.1 } } : undefined} transition={stateSpring}>
            {note.image && <img src={note.image} alt="" />}
            <Grain opacity={0.03} />
          </motion.div>
        </div>
        {latest && <div className={s.tag}><span className={s.line} /><span className="t-mono pre">latest post</span></div>}
      </div>
      <div className={s.text}>
        <motion.h3
          className="t-h3 pre-wrap"
          variants={{ rest: { color: 'rgba(255,255,255,0.5)' }, hover: { color: 'rgb(255,255,255)' } }}
          transition={stateSpring}
        >
          {note.title}
        </motion.h3>
        <motion.p
          className="t-small"
          variants={{ rest: { color: 'rgba(255,255,255,0.25)' }, hover: { color: 'rgba(255,255,255,0.5)' } }}
          transition={stateSpring}
        >
          {formatDate(note.date)}
        </motion.p>
      </div>
      <div className={s.end}><Aim /></div>
    </MotionLink>
  )
}
