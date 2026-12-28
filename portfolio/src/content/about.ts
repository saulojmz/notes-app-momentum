export type Job = { years: string; company: string; role: string }

export const jobs: Job[] = [
  { years: '2026 — 2026', company: 'Better Futures Institute', role: 'Product Designer' },
  { years: '2026 — 2026', company: 'REGA', role: 'Principal Product Designer' },
  { years: '2025 — 2026', company: 'Longhorn Developers', role: 'Lead UX Designer' },
  { years: '2024— 2025', company: 'Texas Convergent + Jump Finance', role: 'Lead Product Designer' },
  { years: '2023', company: 'Scraps Audio', role: 'Designer' },
  { years: '2021 — 2022', company: 'Ghostfuzz', role: 'CEO' },
]

export type Tool = { name: string; category: string; icon: string }

export const tools: Tool[] = [
  { name: 'Framer', category: 'web design', icon: '/media/stack/framer.png' },
  { name: 'Procreate', category: 'illustration', icon: '/media/stack/procreate.png' },
  { name: 'Figma', category: 'product design', icon: '/media/stack/figma.png' },
  { name: 'Notion', category: 'productivity', icon: '/media/stack/notion.png' },
  { name: 'PSN', category: 'fun', icon: '/media/stack/psn.png' },
  { name: 'Zapier', category: 'automation', icon: '/media/stack/zapier.png' },
  { name: 'SoundCloud', category: 'podcasting', icon: '/media/stack/soundcloud.png' },
  { name: 'Swift', category: 'math', icon: '/media/stack/swift.png' },
  { name: 'Mailchimp', category: 'email marketing', icon: '/media/stack/mailchimp.png' },
]
