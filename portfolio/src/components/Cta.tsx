import { ButtonRow } from './ButtonRow'
import { Tagline } from './Tagline'
import s from './Cta.module.css'

export function Cta() {
  return (
    <section className={s.cta}>
      <Tagline>.say hello</Tagline>
      <h2 className={`t-h2 pre-wrap ${s.heading}`}>{"I'm open for work, feel free to  email me to see how can we collaborate"}</h2>
      <ButtonRow to="/contact" label="contact me" newTab />
    </section>
  )
}
