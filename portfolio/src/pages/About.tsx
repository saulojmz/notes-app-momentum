import type { ReactNode } from 'react'
import { Aim } from '../components/Aim'
import { Cta } from '../components/Cta'
import { Grain } from '../components/Grain'
import { PageHeader } from '../components/PageHeader'
import { Rise } from '../components/Rise'
import { StackTool } from '../components/StackTool'
import { Tagline } from '../components/Tagline'
import { jobs, tools, type Job } from '../content/about'
import { MOBILE, useMedia } from '../lib/useMedia'
import { usePageTitle } from '../lib/usePageTitle'
import s from './About.module.css'

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={s.stat}>
      <Tagline>{label}</Tagline>
      <p className="t-h3">{children}</p>
    </div>
  )
}

function JobRow({ job }: { job: Job }) {
  const mobile = useMedia(MOBILE)
  return (
    <li className={s.job}>
      <div className={s.jobText}>
        <p className={`${mobile ? 't-mono' : 't-h3'} ${s.years}`}>{job.years}</p>
        <div>
          <h3 className="t-h3">{job.company}</h3>
          <p className="t-small">{job.role}</p>
        </div>
      </div>
      <div className={s.jobRule}><Aim /></div>
    </li>
  )
}

export default function About() {
  usePageTitle("Saulo's Portfolio")
  return (
    <>
      <PageHeader title="about">
        {"Hi I'm Saulo, I design digital products that help people navigate meaningful real-world and creating experiences that support what matters most."}
      </PageHeader>

      <Rise className={s.stats}>
        <Stat label=".education"><span className={s.burntOrange}>University of Texas (Design BA)</span></Stat>
        <Stat label=".location">Austin, Texas (CST)</Stat>
        <Stat label=".freelance">Available</Stat>
        <img className={s.longhorn} src="/media/about/longhorn.png" alt="" />
      </Rise>

      <Rise className={s.hello}>
        <div className={s.portrait}>
          <img src="/media/about/portrait.jpg" alt="Portrait of Saulo in a black t-shirt and silver necklace" />
          <Grain opacity={0.08} />
        </div>
        <div className={s.helloText}>
          <Tagline>.hello</Tagline>
          <p className={`t-h3 pre-wrap ${s.intro}`}>
            <span className={s.fadingWhite}>
              {"I'm a Design major at UT Austin who uses  design to create positive change in people's lives. I’m currently seeking full time product design roles and mentorship to support my growth. I believe I can make a meaningful impact within design spaces focusing on travel, AI, and positive community impact."}
            </span>
          </p>
          <div className={s.helloEnd}><Aim /></div>
        </div>
      </Rise>

      <Rise className={s.jobs}>
        <Tagline>.work experience</Tagline>
        <ul className={s.jobList}>
          {jobs.map((job) => <JobRow key={job.company} job={job} />)}
        </ul>
      </Rise>

      <Rise className={s.stack}>
        <Tagline>.stack</Tagline>
        <ul className={s.tools}>
          {tools.map((tool) => <StackTool key={tool.name} tool={tool} />)}
        </ul>
      </Rise>

      <Rise className={s.cta}><Cta /></Rise>
    </>
  )
}
