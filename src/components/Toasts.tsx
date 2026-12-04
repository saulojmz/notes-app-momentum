import { useStash } from '@/store';

export function Toasts() {
  const toasts = useStash((s) => s.toasts);
  const dismiss = useStash((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 left-[256px] z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="rise pointer-events-auto flex h-9 items-center gap-3 rounded-lg border border-line bg-card pl-3 pr-1 text-fg shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
          <span>{t.text}</span>
          {t.action && <button className="btn btn-ghost h-7 px-2 text-accent" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
          {!t.action && <span className="w-2" />}
        </div>
      ))}
    </div>
  );
}
