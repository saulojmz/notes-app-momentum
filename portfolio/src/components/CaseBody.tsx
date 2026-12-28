import type { CaseBlock } from '../content/cases/types'
import s from './CaseBody.module.css'

const HEADINGS = {
  // one h1 per page: a level-1 heading only looks like the page title
  1: { Tag: 'h2', className: `t-h1 ${s.h1}` },
  2: { Tag: 'h2', className: `t-h2 ${s.h2}` },
  3: { Tag: 'h3', className: `t-h3 ${s.h3}` },
} as const

/** Blank lines around a block, measured in its own line height. */
const blank = (before = 0, after = 0) =>
  before || after ? { paddingTop: `${before}lh`, paddingBottom: `${after}lh` } : undefined

function Block({ block: b }: { block: CaseBlock }) {
  switch (b.type) {
    case 'heading': {
      const { Tag, className } = HEADINGS[b.level]
      return <Tag className={className} style={blank(b.blankBefore)}>{b.text}</Tag>
    }
    case 'paragraph':
      return <p className={`t-body pre-wrap ${s.paragraph}`} style={blank(b.blankBefore, b.blankAfter)}>{b.text}</p>
    case 'image': {
      const width = b.maxWidth ?? b.width / 2
      return <img className={s.image} src={b.src} alt={b.alt} width={width} height={(width * b.height) / b.width} loading="lazy" />
    }
    case 'video':
      return (
        <video className={s.video} src={b.src} aria-label={b.label} width={b.width} height={b.height} autoPlay loop muted playsInline />
      )
    case 'list':
      return (
        <ol className={`t-body pre-wrap ${s.list}`}>
          {b.items.map((item) => (
            <li key={item.lead}><strong>{item.lead}</strong><br />{item.text}</li>
          ))}
        </ol>
      )
    case 'spacer':
      return <div className={b.size === 'h2' ? `t-h2 ${s.h2}` : `t-body ${s.paragraph}`} style={{ height: `${b.lines ?? 1}lh` }} />
  }
}

/** The case-study story, rendered from content blocks. */
export function CaseBody({ blocks }: { blocks: CaseBlock[] }) {
  return (
    <div className={s.body}>
      {blocks.map((block, i) => <Block key={i} block={block} />)}
    </div>
  )
}
