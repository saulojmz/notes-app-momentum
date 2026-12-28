import { Cta } from '../components/Cta'
import { NotePreview } from '../components/NotePreview'
import { PageHeader } from '../components/PageHeader'
import { Rise } from '../components/Rise'
import { notes } from '../content/notes'
import { usePageTitle } from '../lib/usePageTitle'
import s from './Notes.module.css'

export default function Notes() {
  usePageTitle("Saulo's Portfolio")
  const [latest, ...older] = notes
  return (
    <>
      <PageHeader title="notes" />
      {/* both lists stay in the page when empty: the original keeps their section gaps */}
      <Rise className={s.section}>{latest && <NotePreview note={latest} latest />}</Rise>
      <Rise className={`${s.section} ${s.older}`}>
        {older.map((note) => <NotePreview key={note.slug} note={note} />)}
      </Rise>
      <Rise className={s.section}><Cta /></Rise>
    </>
  )
}
