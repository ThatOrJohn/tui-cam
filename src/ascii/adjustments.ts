import type { Adjustments } from "./render.ts";

export const defaults: Adjustments = { exposure: 0, contrast: 100, density: 100, motion: 100, background: 100 };
export const controls = [
  { key: "exposure", label: "Exposure", min: -3, max: 3, step: .25 },
  { key: "contrast", label: "Contrast", min: 0, max: 200, step: 10 },
  { key: "density", label: "Density", min: 25, max: 100, step: 5 },
  { key: "motion", label: "Motion", min: 0, max: 200, step: 10 },
  { key: "background", label: "Background", min: 0, max: 100, step: 10 },
] as const;
