import { useEffect, useState } from 'react';
import type { CaptureSettings } from '@shared/types';
import { api, isMac } from '@/lib/api';

function keys(accelerator: string): string {
  return accelerator.replace('CommandOrControl', isMac() ? '⌘' : 'Ctrl').replace(/\+/g, isMac() ? '' : '+');
}

export function CaptureSection() {
  const [s, setS] = useState<CaptureSettings | null>(null);
  useEffect(() => { void api().captureSettings().then(setS); }, []);

  return (
    <section className="mt-12">
      <h2 className="text-[15px] font-medium text-fg">Screenshots</h2>
      <p className="mt-1 text-fg-2">Press the shortcut in any app, drag a rectangle, and the clip lands in the board you have open. With no board open it goes where the last one went.</p>
      <div className="mt-4 flex items-center gap-3 rounded-lg border border-line bg-card p-3">
        <label className="flex min-w-0 flex-1 items-center gap-3">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={s?.enabled ?? true} disabled={!s}
            onChange={(e) => void api().setCaptureEnabled(e.target.checked).then(setS)} />
          <span className="text-fg">Clip a screenshot from anywhere</span>
          {s && <span className="kbd ml-1">{keys(s.accelerator)}</span>}
        </label>
        <button className="btn" disabled={!s?.enabled || !s.registered} onClick={() => void api().captureNow()}>Try it</button>
      </div>
      {s && s.enabled && !s.registered && (
        <p className="mt-2 text-[12px] text-danger">Another app is holding {keys(s.accelerator)}, so the shortcut is off until it lets go.</p>
      )}
    </section>
  );
}
