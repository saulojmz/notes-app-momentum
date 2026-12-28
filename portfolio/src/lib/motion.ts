import type { Transition } from 'motion/react'

/** Every section on every page rises in with this spring. */
export const riseSpring: Transition = { type: 'spring', stiffness: 400, damping: 30, mass: 1 }

/** Component state changes (nav, aim marker, cards). */
export const stateSpring: Transition = { type: 'spring', stiffness: 500, damping: 60, mass: 1 }

/** Project cards tween their arrow on hover. */
export const cardHover: Transition = { duration: 0.1, ease: 'linear' }

/** Bouncy hover on the hero sketch. */
export const hoverSpring: Transition = { type: 'spring', bounce: 0.2, duration: 0.4 }

export const PERSPECTIVE = 1200
