// Loaded only in benchmark children. Observe frames after OpenTUI draws the grid.
import { writeFileSync } from "node:fs";
import { TuiCamApp } from "../src/app/app.ts";
import { MockCamera } from "../src/camera/mock-camera.ts";

let sequence = 0;
const getFrame = MockCamera.prototype.getFrame;
MockCamera.prototype.getFrame = function () {
  sequence = this["t"]; // MockCamera increments t once per generated frame.
  return getFrame.call(this);
};

const initialize = TuiCamApp.prototype.initialize;
TuiCamApp.prototype.initialize = async function (renderer) {
  await initialize.call(this, renderer);
  let previous = 0;
  const samples: number[][] = [];
  this.renderer.addPostProcessFn(() => {
    if (!this.viewport.snapshot || sequence === previous) return;
    previous = sequence;
    samples.push([performance.now(), sequence]);
  });
  process.on("exit", () => {
    writeFileSync("frames.json", JSON.stringify({ samples, peak: process.resourceUsage().maxRSS }));
  });
};
