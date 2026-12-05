import { useStash } from '@/store';
import { api } from '@/lib/api';

function describe(u: { state: string; version?: string; percent?: number; reason?: string; checkedAt?: number }): string {
  switch (u.state) {
    case 'checking': return 'Checking…';
    case 'downloading': return `Downloading ${u.version ?? 'update'}… ${u.percent ?? 0}%`;
    case 'ready': return `Stash ${u.version} is downloaded and will install when you restart.`;
    case 'up-to-date': return 'You are on the latest version.';
    case 'error': return u.reason ?? 'Could not check for updates.';
    case 'unavailable': return u.reason ?? 'Updates are not available in this build.';
    default: return 'Stash checks for updates when it opens and every few hours after that.';
  }
}

export function UpdatesSection() {
  const update = useStash((s) => s.update);
  const setUpdate = useStash((s) => s.setUpdate);
  const busy = update?.state === 'checking' || update?.state === 'downloading';
  const ready = update?.state === 'ready';

  return (
    <section className="mt-12">
      <h2 className="text-[15px] font-medium text-fg">Updates</h2>
      <p className="mt-1 text-fg-2">New versions download in the background from GitHub. Installing one is a restart, not a reinstall: your boards and settings stay where they are.</p>
      <div className="mt-4 flex items-center gap-3 rounded-lg border border-line bg-card p-3">
        <div className="min-w-0 flex-1">
          <div className="text-fg">Stash <span className="tnum font-mono text-[12px] text-fg-2">{update?.current ?? '…'}</span></div>
          <div className="truncate text-[12px] text-fg-3" aria-live="polite">{update ? describe(update) : ''}</div>
        </div>
        {ready
          ? <button className="btn btn-primary" onClick={() => void api().installUpdate()}>Restart to update</button>
          : <button className="btn" disabled={busy || update?.state === 'unavailable'} onClick={() => void api().checkForUpdates().then(setUpdate)}>Check now</button>}
      </div>
    </section>
  );
}
