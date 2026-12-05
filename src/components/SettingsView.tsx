import { useStash } from '@/store';
import { api, isMac, modKey, revealLabel } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { UpdatesSection } from './UpdatesSection';
import { CaptureSection } from './CaptureSection';

export function SettingsView() {
  const settings = useStash((s) => s.settings);
  const boards = useStash((s) => s.boards);
  const pins = useStash((s) => s.pins);
  const chooseLibrary = useStash((s) => s.chooseLibrary);
  const list = Object.values(pins);
  const bytes = list.reduce((n, p) => n + (p.bytes ?? 0), 0);

  return (
    <div className="mx-auto w-full max-w-[720px] pb-16">
      <h1 className="text-[22px] font-medium leading-7 text-fg">Settings</h1>

      <section className="mt-10">
        <h2 className="text-[15px] font-medium text-fg">Library</h2>
        <p className="mt-1 text-fg-2">Every board is a folder here and every pin is a file in it. Open it in your file browser, back it up, sync it, or point another tool at it.</p>
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-card p-3">
          <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg" title={settings.libraryPath}>{settings.libraryPath}</code>
          <button className="btn btn-ghost" onClick={() => void api().revealLibrary()}>{revealLabel()}</button>
          <button className="btn" onClick={() => void chooseLibrary()}>Change…</button>
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-4">
          <div><dt className="text-[12px] text-fg-3">Boards</dt><dd className="tnum font-mono text-[15px] text-fg">{boards.length}</dd></div>
          <div><dt className="text-[12px] text-fg-3">Pins</dt><dd className="tnum font-mono text-[15px] text-fg">{list.length}</dd></div>
          <div><dt className="text-[12px] text-fg-3">On disk</dt><dd className="tnum font-mono text-[15px] text-fg">{formatBytes(bytes) || '0 B'}</dd></div>
        </dl>
      </section>

      <section className="mt-12">
        <h2 className="text-[15px] font-medium text-fg">Keyboard</h2>
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
          {[
            ['New board', `${modKey()}N`], ['Search', `${modKey()}F`], ['Import', `${modKey()}I`], ['Paste image or links into the open board', `${modKey()}V`],
            ['Select all', `${modKey()}A`], ['Undo a delete or move', `${modKey()}Z`], ['Quick look at the selected pin', 'Space'], ['Clip a screenshot, from any app', isMac() ? '⌘⌥S' : 'Ctrl+Alt+S'], ['Add to selection', isMac() ? '⌘ click' : 'Ctrl click'], ['Select a range', '⇧ click'], ['Move selected to the Trash', isMac() ? '⌫' : 'Del'], ['Close or deselect', 'Esc'],
          ].map(([label, key]) => (
            <li key={label} className="flex h-9 items-center justify-between px-3">
              <span className="text-fg-2">{label}</span>
              <span className="kbd">{key}</span>
            </li>
          ))}
        </ul>
      </section>

      <CaptureSection />

      <UpdatesSection />

      <section className="mt-12">
        <h2 className="text-[15px] font-medium text-fg">Privacy</h2>
        <p className="mt-1 text-fg-2">Stash has no account and sends nothing anywhere. The only network use is downloading an image from a link you gave it, and asking GitHub whether a newer Stash exists. Deleted pins can be undone until you quit; after that they go to the system Trash, not straight to oblivion.</p>
      </section>
    </div>
  );
}
