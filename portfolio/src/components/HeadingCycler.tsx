import { useEffect, useState } from 'react'
import s from './HeadingCycler.module.css'

const EASE = 'cubic-bezier(0.44, 0, 0.56, 1)'

/** Second line of the hero: rolls through `phrases`, reserving the height of the tallest one. */
export function HeadingCycler({ phrases, interval = 2, duration = 0.3 }: { phrases: string[]; interval?: number; duration?: number }) {
  const [index, setIndex] = useState(0)
  const [rolling, setRolling] = useState(false)

  useEffect(() => {
    let done: ReturnType<typeof setTimeout>
    const tick = setInterval(() => {
      setRolling(true)
      done = setTimeout(() => {
        setIndex((i) => (i + 1) % phrases.length)
        setRolling(false)
      }, duration * 1000)
    }, interval * 1000)
    return () => { clearInterval(tick); clearTimeout(done) }
  }, [phrases.length, interval, duration])

  const transition = rolling ? `transform ${duration}s ${EASE}, opacity ${duration}s ${EASE}` : 'none'
  return (
    <span className={s.cycler}>
      {phrases.map((p) => <span key={p} className={s.sizer} aria-hidden="true">{p}</span>)}
      <span className={s.phrase} style={{ transition, transform: `translateY(${rolling ? '-100%' : '0'})`, opacity: rolling ? 0 : 1 }}>
        {phrases[index]}
      </span>
      <span className={s.phrase} aria-hidden="true" style={{ transition, transform: `translateY(${rolling ? '0' : '100%'})`, opacity: rolling ? 1 : 0 }}>
        {phrases[(index + 1) % phrases.length]}
      </span>
    </span>
  )
}
