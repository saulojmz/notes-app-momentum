import { Aim } from './Aim'
import { Button } from './Button'
import s from './ButtonRow.module.css'

/** Button parked on the grid's middle column, with a crosshair on the far-right line. */
export function ButtonRow({ to, label, newTab }: { to: string; label: string; newTab?: boolean }) {
  return (
    <div className={s.row}>
      <div className={s.filler} />
      <div className={s.button}><Button to={to} newTab={newTab}>{label}</Button></div>
      <div className={s.end}><Aim /></div>
    </div>
  )
}
