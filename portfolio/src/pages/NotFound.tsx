import { Aim } from '../components/Aim'
import { ButtonRow } from '../components/ButtonRow'
import { PageHeader } from '../components/PageHeader'
import { Rise } from '../components/Rise'
import { usePageTitle } from '../lib/usePageTitle'
import s from './NotFound.module.css'

export default function NotFound() {
  usePageTitle("Saulo's Portfolio")
  return (
    <>
      <PageHeader title="oops…" />
      <Rise className={`t-h1 ${s.code}`}>
        <span>4</span><span>0</span><span>4</span>
        <Aim className={s.aim} />
      </Rise>
      <Rise className={s.action}><ButtonRow to="/" label="back to homepage" /></Rise>
    </>
  )
}
