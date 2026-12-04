import { Download, Plus } from 'lucide-react';
import { useStash } from '@/store';
import { modKey } from '@/lib/api';

/** First run: no boards, nothing to look at. Teach the two gestures and get out of the way. */
export function FirstRun() {
  const setNewBoardOpen = useStash((s) => s.setNewBoardOpen);
  const setView = useStash((s) => s.setView);
  const libraryPath = useStash((s) => s.settings.libraryPath);
  return (
    <div className="rise mx-auto mt-[14vh] max-w-[440px]">
      <h1 className="text-[22px] font-medium leading-7 text-fg">Your images, as files</h1>
      <p className="mt-2 text-fg-2">
        Drag an image from any website into a board, or copy one and press <span className="kbd">{modKey()}V</span>. Stash keeps a copy in <code className="font-mono text-[12px] text-fg">{libraryPath}</code> and remembers where it came from.
      </p>
      <div className="mt-6 flex gap-2">
        <button className="btn btn-primary" onClick={() => setNewBoardOpen(true)}><Plus size={16} strokeWidth={1.5} /> New board</button>
        <button className="btn" onClick={() => setView({ kind: 'import' })}><Download size={16} strokeWidth={1.5} /> Bring in existing boards</button>
      </div>
    </div>
  );
}

export function EmptyBoard({ name }: { name: string }) {
  return (
    <div className="rise mx-auto mt-[14vh] max-w-[400px] text-center">
      <p className="text-[15px] text-fg">{name} is empty</p>
      <p className="mt-1 text-fg-2">Drop an image here, paste one with <span className="kbd">{modKey()}V</span>, or paste links to pins and posts.</p>
    </div>
  );
}

export function NoResults({ query }: { query: string }) {
  return (
    <div className="mx-auto mt-[14vh] max-w-[400px] text-center">
      <p className="text-[15px] text-fg">Nothing matches “{query}”</p>
      <p className="mt-1 text-fg-2">Search looks at titles, the site an image came from, and board names.</p>
    </div>
  );
}
