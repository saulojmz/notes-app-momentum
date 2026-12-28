export type Project = {
  slug: string
  title: string
  year: string
  category: string
  /** Card background and the accent color inside the case study. */
  color: string
  textColor: string
  cover: string
  /** One-sentence statement: case-study header and the projects index. */
  summary: string
}

/** Order here is the order everywhere: home, projects, "see also". */
export const projects: Project[] = [
  {
    slug: 'buffi',
    title: 'Buffi: Transit Studio',
    year: '2026',
    category: 'UI/UX',
    color: 'rgb(59, 140, 255)',
    textColor: '#fff',
    cover: '/media/buffi/cover.png',
    summary:
      'Designing a centralized transit-planning workspace for VIA Metropolitan Transit, integrated alongside a AI chat product with dynamic data visualization',
  },
  {
    slug: 'jump-finance',
    title: 'Jump Finance',
    year: '2025',
    category: 'UI/UX',
    color: 'rgb(52, 194, 125)',
    textColor: '#fff',
    cover: '/media/jump/cover.png',
    summary: 'Reimagining Jump Finance: Research Driven Redesign of the Student Academic Experience',
  },
]
