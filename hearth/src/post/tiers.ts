import type { QualityTier } from '../core/contracts';

export interface TierSpec {
  /** Pixel budget for the room render; the overlay always gets the full drawing buffer so text stays sharp. */
  roomPixels: number;
  roomSamples: number;
  overlaySamples: number;
  aoSlices: number;
  aoSteps: number;
  /** AO resolution relative to the room target. */
  aoScale: number;
  /** Fixed height of the blur/bloom working image: cost and look are independent of screen size. */
  workHeight: number;
  bokehTaps: number;
  bloomMips: number;
  /** Ceiling for the DPR we suggest, expressed as output pixels. */
  outputPixels: number;
}

export const TIERS: Record<QualityTier, TierSpec> = {
  low: { roomPixels: 1.0e6, roomSamples: 2, overlaySamples: 4, aoSlices: 2, aoSteps: 3, aoScale: 0.5, workHeight: 360, bokehTaps: 32, bloomMips: 5, outputPixels: 2.4e6 },
  medium: { roomPixels: 2.1e6, roomSamples: 4, overlaySamples: 4, aoSlices: 2, aoSteps: 4, aoScale: 0.5, workHeight: 450, bokehTaps: 48, bloomMips: 5, outputPixels: 4.2e6 },
  high: { roomPixels: 3.8e6, roomSamples: 4, overlaySamples: 4, aoSlices: 3, aoSteps: 5, aoScale: 0.5, workHeight: 540, bokehTaps: 64, bloomMips: 6, outputPixels: 6.0e6 },
  ultra: { roomPixels: 8.3e6, roomSamples: 4, overlaySamples: 4, aoSlices: 4, aoSteps: 6, aoScale: 0.5, workHeight: 720, bokehTaps: 96, bloomMips: 6, outputPixels: 8.8e6 },
};
