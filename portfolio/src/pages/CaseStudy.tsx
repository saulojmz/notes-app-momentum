import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Aim } from '../components/Aim'
import { CaseBody } from '../components/CaseBody'
import { CaseMeta } from '../components/CaseMeta'
import { Cta } from '../components/Cta'
import { PageHeader } from '../components/PageHeader'
import { Rise } from '../components/Rise'
import { SeeAlso } from '../components/SeeAlso'
import { Tagline } from '../components/Tagline'
import { getCase } from '../content/cases'
import type { CaseImage, CaseStudy as Case } from '../content/cases/types'
import { projects } from '../content/projects'
import { usePageTitle } from '../lib/usePageTitle'
import s from './CaseStudy.module.css'
import NotFound from './NotFound'

/** Full-height image that opens enlarged, keeping its on-page crop. Click outside it or press Escape to close. */
function ZoomImage({ src, alt, lazy }: { src: string; alt: string; lazy?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [ratio, setRatio] = useState<number | null>(null)
  const isOpen = ratio !== null
  return (
    <>
      <button
        type="button"
        className={s.zoom}
        style={{ opacity: isOpen ? 0 : 1 }}
        aria-label={`Enlarge image: ${alt}`}
        onClick={(e) => {
          const { width, height } = e.currentTarget.getBoundingClientRect()
          setRatio(width / height)
          dialog.current?.showModal()
        }}
      >
        <img src={src} alt="" loading={lazy ? 'lazy' : undefined} />
      </button>
      <dialog
        ref={dialog}
        className={s.lightbox}
        aria-label={alt}
        onClose={() => setRatio(null)}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        {isOpen && <img src={src} alt={alt} style={{ aspectRatio: ratio, width: `min(100%, calc((100vh - 96px) * ${ratio}))` }} />}
      </dialog>
    </>
  )
}

function Statement({ label, text, color }: { label: string; text: string; color: string }) {
  return (
    <div className={s.statement}>
      <h3 className="t-h3" style={{ color }}>{label}</h3>
      <div className={s.statementText}>
        <p className="t-body pre-wrap">{text}</p>
        <Aim />
      </div>
    </div>
  )
}

function GalleryItem({ image, index, color }: { image: CaseImage; index: number; color: string }) {
  return (
    <Rise className={s.galleryItem}>
      <Tagline color={color} lineColor={`color-mix(in srgb, ${color} 50%, transparent)`}>
        {String(index + 1).padStart(2, '0')}
      </Tagline>
      <ZoomImage src={image.src} alt={image.alt} lazy />
      <Aim />
    </Rise>
  )
}

function CaseStudyPage({ study, projectIndex }: { study: Case; projectIndex: number }) {
  usePageTitle(study.pageTitle)
  const project = projects[projectIndex]
  const { color } = project
  return (
    <>
      <PageHeader narrow title={project.title} />
      <Rise className={s.summary}><p className="t-h2 pre-wrap">{project.summary}</p></Rise>

      <Rise className={s.cover}>
        <div className={s.coverTag}><Tagline color={color} lineColor={color}>00</Tagline></div>
        <ZoomImage src={project.cover} alt={study.coverAlt} />
      </Rise>

      <Rise className={s.statements}>
        <Statement label="problem" text={study.problem} color={color} />
        <Statement label="solution" text={study.solution} color={color} />
      </Rise>

      <Rise className={s.story}>
        <CaseBody blocks={study.body} />
        <CaseMeta
          color={color}
          items={[
            { label: 'year', value: project.year },
            { label: 'timeframe', value: study.timeframe },
            { label: 'tools', value: study.tools },
            { label: 'category', value: project.category },
          ]}
        />
      </Rise>

      {/* rendered even when empty: the original keeps this slot's gap above "see also" */}
      <div className={s.gallery}>
        {study.gallery?.map((image, i) => <GalleryItem key={image.src} image={image} index={i} color={color} />)}
      </div>

      <SeeAlso projects={projects.filter((p) => p !== project)} />
      <Rise className={s.cta}><Cta /></Rise>
    </>
  )
}

export default function CaseStudy() {
  const { slug } = useParams()
  const study = getCase(slug)
  const projectIndex = projects.findIndex((p) => p.slug === slug)
  if (!study || projectIndex < 0) return <NotFound />
  // keyed so moving between case studies remounts the page and replays the reveal
  return <CaseStudyPage key={slug} study={study} projectIndex={projectIndex} />
}
