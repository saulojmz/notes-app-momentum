/** Everything an art director would want to nudge, in one place. Read live every frame unless noted. */
export const TUNE = {
  /** Linear radiance of flat, unshadowed paper. The grade is an identity below 0.76 with a soft shoulder above; 0.84 lands near sRGB 0.91. */
  paperLevel: 0.84,
  /** Share of page light that comes from the soft key (the rest is ambient). Higher = stronger page shadows. */
  keyShare: 0.6,
  /** Exaggerates the shadow a moving leaf casts (1 = physically plausible for a broad lamp). */
  castShadow: 1.8,
  /** Fraction of the paper level used while the book is still in the shelf / out in the dark room. */
  roomLevel: 0.24,
  /** Multiplier on ink darkness: >1 thickens faint scans. */
  inkGamma: 1.12,
  showThrough: 0.035,
  fibreNormal: 0.55,
  fibreAlbedo: 0.12,
  /** Firelight passing through a lifted sheet. */
  translucency: 0.34,
  fireDirect: 0.26,
  /** How much page brightness breathes with the fire (kept tiny so reading is calm). */
  flicker: 0.05,

  /** Outward slide of a stack per metre of thickness. */
  fan: 0.74,

  /** Fraction of viewport height / width the open book may fill. */
  fillHeight: 0.9,
  fillWidth: 0.95,
  /** Top edge leans away from the reader, radians. */
  tilt: 0.07,

  turnSeconds: 0.84,
  quickTurnSeconds: 0.62,
  riffleSeconds: 0.56,
  riffleGap: 0.055,
  riffleSheets: 7,
  turnGap: 0.1,
  maxInFlight: 4,

  flySeconds: 1.2,
  openAt: 0.92,
  openSeconds: 0.95,
  closeSpeed: 1.2,
  maxZoom: 3.5,
};
