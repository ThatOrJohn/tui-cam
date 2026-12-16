import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { startSegmentation } from "../src/pipeline/person.ts";
import { CellRenderer } from "../src/ascii/render.ts";
import { rasterize } from "../src/ascii/png.ts";
import { CpuShaderPipeline } from "../src/pipeline/shader-pipeline.ts";

const path = Bun.argv[2];
assert(path && statSync(path).isFile(), "Supply a local, centered, head-and-shoulders photo");
const photo = await loadImage(Buffer.from(await Bun.file(path).arrayBuffer()));
const width = 640, height = 360;
const ctx = createCanvas(width, height).getContext("2d");
const renderer = new CellRenderer();
const pipeline = new CpuShaderPipeline(width, height);
const style = { preset: "thermal", ramp: " #", color: false, supersample: false } as const;
const vision = startSegmentation(width, height);
let firstCenter: number | undefined;
let maxDrift = 0;

try {
  // Move by small steps, then jump back across the frame to expose stale masks.
  for (const x of [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 240, 280, 320, 340, 0]) {
    ctx.fillStyle = "#6488a1";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(photo, x, 0, 300, height);
    const frame = { width, height, timestamp: performance.now(), data: ctx.getImageData(0, 0, width, height).data };
    const processed = pipeline.processFrame(frame, "none", false);
    const render = () => rasterize(renderer.render(processed, style, 128, 36, 0),
      { width: 1280, height: 720, scale: 1 });
    const original = render().toBuffer("image/png");
    processed.mask = await vision.segment(frame);
    const output = render().getContext("2d").getImageData(0, 0, 1280, 720).data;
    let solid = 0, soft = 0, sum = 0, outside = 0;
    for (let i = 3; i < output.length; i += 4) {
      const offset = ((i >> 2) % 1280) / 2 - x;
      const alpha = output[i]!;
      if (alpha > 240) {
        solid++;
        sum += offset;
      } else if (alpha > 15) soft++;
      if ((offset < -5 || offset > 305) && alpha > 15) outside++;
    }
    assert(solid > 10000 && soft > 100, "Expected an opaque person with feathered edges");
    assert.equal(outside, 0, "Old silhouette or background leaked beyond the photo");
    firstCenter ??= sum / solid;
    maxDrift = Math.max(maxDrift, Math.abs(sum / solid - firstCenter));
    processed.mask = undefined;
    assert(original.equals(render().toBuffer("image/png")), "Disabling removal changed the full frame");
  }
  assert(maxDrift < 5, "Mask drifted by five or more source pixels");
  console.log(`16 positions passed. Maximum horizontal centroid drift: ${maxDrift.toFixed(2)} source pixels.`);
} finally {
  vision.stop();
}
