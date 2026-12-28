import { Outlet, ScrollRestoration } from 'react-router-dom'
import { Footer } from './Footer'
import { Nav } from './Nav'
import { PageGrid } from './PageGrid'
import s from './Layout.module.css'

/** Page sections are direct flex children of `.page`, spaced by --section-gap. */
export function Layout() {
  return (
    <div className={s.page}>
      <Nav />
      <PageGrid />
      <main className={s.main}><Outlet /></main>
      <Footer />
      {/* first loads all share the key "default", so key those by path or they inherit another page's scroll */}
      <ScrollRestoration getKey={(l) => (l.key === 'default' ? l.pathname : l.key)} />
    </div>
  )
}
