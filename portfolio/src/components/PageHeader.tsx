import type { ReactNode } from 'react'
import { Aim } from './Aim'
import { Rise } from './Rise'
import s from './PageHeader.module.css'

/** Big page title, then an indented statement below it. Used by every inner page. */
export function PageHeader({ title, children, narrow }: { title: string; children?: ReactNode; narrow?: boolean }) {
  return (
    <>
      <Rise className={s.hero}>
        <h1 className={`t-h1 pre-wrap ${narrow ? s.narrow : s.title}`}>{title}</h1>
        <Aim />
      </Rise>
      {children && (
        <Rise className={s.description}>
          <p className={`t-h2 pre-wrap ${s.statement}`}>{children}</p>
        </Rise>
      )}
    </>
  )
}
