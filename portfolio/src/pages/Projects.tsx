import { Cta } from '../components/Cta'
import { PageHeader } from '../components/PageHeader'
import { ProjectRow } from '../components/ProjectRow'
import { projects } from '../content/projects'
import { usePageTitle } from '../lib/usePageTitle'
import s from './Projects.module.css'

export default function Projects() {
  usePageTitle("Saulo's Portfolio")
  return (
    <>
      <PageHeader title="projects">Two focused case studies in student finance and thoughtful product design.</PageHeader>
      <div className={s.list}>
        {projects.map((p) => <ProjectRow key={p.slug} project={p} />)}
      </div>
      <Cta />
    </>
  )
}
