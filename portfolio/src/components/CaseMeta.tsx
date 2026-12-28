import s from './CaseMeta.module.css'

/** Sticky facts column beside the story, tinted with the project color. */
export function CaseMeta({ items, color }: { items: { label: string; value: string }[]; color: string }) {
  return (
    <dl className={s.meta} style={{ color }}>
      {items.map(({ label, value }) => (
        <div key={label} className={s.item}>
          <dt className={`t-mono ${s.label}`}><span>{label}</span></dt>
          <dd className={`t-body ${s.value}`}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
