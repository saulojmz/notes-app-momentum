import { useSyncExternalStore } from 'react'

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
  )
}

/** Breakpoints of the original site. */
export const MOBILE = '(max-width: 809.98px)'
export const TABLET_DOWN = '(max-width: 1023.98px)'
export const LAPTOP_DOWN = '(max-width: 1439.98px)'
