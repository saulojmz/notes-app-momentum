import { useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import { Aim } from '../components/Aim'
import { PageHeader } from '../components/PageHeader'
import { Rise } from '../components/Rise'
import { SocialCard } from '../components/SocialCard'
import { LINKEDIN } from '../lib/links'
import { usePageTitle } from '../lib/usePageTitle'
import s from './Contact.module.css'

const EMAIL = 'saulo.jimenez@utexas.edu'

type Field = 'name' | 'email' | 'message'

const isValid: Record<Field, (value: string) => boolean> = {
  name: (v) => v.trim() !== '',
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
  message: (v) => v.trim() !== '',
}

function mailto({ name, email, message }: Record<Field, string>) {
  const subject = `Portfolio message from ${name}`
  const body = `${message}\n\n${name}\n${email}`.replace(/\r?\n/g, '\r\n')
  return `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** There is no backend: a valid submit opens the visitor's mail app with the message filled in. */
function ContactForm() {
  const [values, setValues] = useState<Record<Field, string>>({ name: '', email: '', message: '' })
  const [invalid, setInvalid] = useState<Field[]>([])

  const bind = (field: Field, label: string) => ({
    name: field,
    placeholder: label,
    'aria-label': label,
    'aria-invalid': invalid.includes(field),
    className: s.field,
    value: values[field],
    onChange: (e: { target: { value: string } }) => {
      const { value } = e.target
      setValues((v) => ({ ...v, [field]: value }))
      setInvalid((fields) => fields.filter((f) => f !== field))
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const failed = (Object.keys(values) as Field[]).filter((f) => !isValid[f](values[f]))
    setInvalid(failed)
    if (failed.length === 0) window.location.href = mailto(values)
  }

  return (
    <form className={s.form} onSubmit={submit}>
      <input type="text" autoComplete="name" {...bind('name', 'Name')} />
      <input type="email" autoComplete="email" {...bind('email', 'Email')} />
      <textarea {...bind('message', 'Message')} />
      <motion.button type="submit" className={s.submit} whileHover={{ opacity: 0.8 }} transition={{ duration: 0.3 }}>
        Submit
      </motion.button>
    </form>
  )
}

const LinkedInTile = () => (
  <svg viewBox="0 0 256 256" width="100%" height="100%" fill="currentColor" aria-hidden="true">
    <path d="M216,26H40A14,14,0,0,0,26,40V216a14,14,0,0,0,14,14H216a14,14,0,0,0,14-14V40A14,14,0,0,0,216,26Zm2,190a2,2,0,0,1-2,2H40a2,2,0,0,1-2-2V40a2,2,0,0,1,2-2H216a2,2,0,0,1,2,2ZM94,112v64a6,6,0,0,1-12,0V112a6,6,0,0,1,12,0Zm88,28v36a6,6,0,0,1-12,0V140a22,22,0,0,0-44,0v36a6,6,0,0,1-12,0V112a6,6,0,0,1,12,0v2.11A34,34,0,0,1,182,140ZM98,84A10,10,0,1,1,88,74,10,10,0,0,1,98,84Z" />
  </svg>
)

export default function Contact() {
  usePageTitle("Saulo's Portfolio")
  return (
    <>
      <PageHeader title="Say hello">
        {`Let's collaborate.  Email setup still in progress. Email me at ${EMAIL}`}
      </PageHeader>

      <Rise className={s.row}>
        <ContactForm />
        <div className={s.socials}>
          <SocialCard href={LINKEDIN} name="linkedin" handle="@Saulo Jimenez" icon={<LinkedInTile />} />
          <Aim className={s.aim} />
        </div>
      </Rise>
    </>
  )
}
