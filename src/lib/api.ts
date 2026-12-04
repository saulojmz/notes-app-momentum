import type { StashApi } from '@shared/types';
import { createMockApi } from './mockApi';

declare global {
  interface Window { stash?: StashApi }
}

let cached: StashApi | null = null;

/** The preload bridge in Electron; an in-memory stand-in when the renderer runs alone in a browser. */
export function api(): StashApi {
  if (cached) return cached;
  if (window.stash) return (cached = window.stash);
  if (import.meta.env.DEV) return (cached = createMockApi());
  throw new Error('Stash bridge is not available');
}

export function isMac(): boolean {
  return api().platform === 'darwin';
}

/** The modifier key as people see it on their keyboard. */
export function modKey(): string {
  return isMac() ? '⌘' : 'Ctrl+';
}

/** What the OS calls its file browser. */
export function revealLabel(): string {
  const platform = api().platform;
  return platform === 'darwin' ? 'Show in Finder' : platform === 'win32' ? 'Show in Explorer' : 'Show folder';
}
