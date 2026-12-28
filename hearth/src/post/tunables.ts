export type PostDebug = 'none' | 'ao' | 'bloom' | 'blur' | 'coc' | 'room' | 'overlay';

/** Everything here is read every frame, so the art-direction pass can poke it live. */
export function defaultTunables() {
  return {
    exposure: 1.3,         // room only; the open page always sits at 1
    /** Fine texture crispness in the room; cannot ring. 0 = off. */
    microContrast: 0.5,

    aoRadius: 0.24,        // metres
    aoIntensity: 1.0,      // 0 = off
    aoPower: 1.5,
    /** AO fades out between these linear luminances: hot things make light, they don't receive dirt. */
    aoProtectLo: 0.7,
    aoProtectHi: 2.2,

    bloomStrength: 0.14,
    bloomThreshold: 1.0,   // linear luminance; paper and glints stay below
    bloomKnee: 0.6,
    /** 0 = tight halo, 1 = wide atmospheric glow. */
    bloomSpread: 0.55,
    /** Small red-orange push on the widest glow, like halation in film stock. */
    halation: 0.35,

    /** Full-focus blur disc radius as a fraction of frame height. */
    focusRadius: 0.013,
    focusDim: 0.68,        // on top of exposure, so 0.88 net when reading
    focusWarmth: 0.12,
    focusVignette: 0.45,
    /** How strongly small highlights bloom into discs. */
    bokehBoost: 2.5,
    /** Aperture blades: 0 = perfect circle, 1 = hard polygon. */
    bokehBlades: 7,
    bokehPolygon: 0.35,
    /** Cat-eye squeeze towards the corners. */
    bokehCatEye: 0.35,
    /** Lens blur at the home view, fraction of frame height per dioptre of defocus. 0 = off. */
    homeDof: 0.0045,

    toneMap: 'hearth' as 'hearth' | 'agx' | 'aces' | 'neutral',
    contrast: 1.0,
    saturation: 1.0,
    splitTone: 1.0,
    vignette: 0.28,
    grain: 0.012,
    /** Lateral fringe at the extreme corner, fraction of frame height. */
    chromaticAberration: 0.0003,

    /** Focus at which the room switches to its small render; the blur disc hides the difference from about 0.35 on. */
    softRoomFrom: 0.5,
    /** Room frames per second once fully blurred behind the book. */
    readingRoomFps: 30,
    debug: 'none' as PostDebug,
  };
}
export type PostTunables = ReturnType<typeof defaultTunables>;
