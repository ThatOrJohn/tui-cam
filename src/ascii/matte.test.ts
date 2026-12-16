import { expect, test } from "bun:test";
import { parseConfig } from "../config.ts";
import { getAction } from "../app/controls.ts";
import { CpuShaderPipeline } from "../pipeline/shader-pipeline.ts";
import { CellRenderer } from "./render.ts";
import { rasterize } from "./png.ts";
import { frameText } from "./text.ts";
import { FrameHistory } from "./history.ts";

const style = { preset: "classic", ramp: " #", color: false, supersample: false } as const;
const input = { width: 8, height: 4, data: new Uint8ClampedArray(128).fill(255), timestamp: 0 };
const pipeline = new CpuShaderPipeline(8, 4);

function render(renderer: CellRenderer, alpha?: number[], mirrored = false) {
  const mask = alpha && { width: 8, height: 1, data: Uint8Array.from(alpha) };
  const frame = pipeline.processFrame({ ...input, mask }, "none", mirrored);
  // Center cropping takes the middle four mask columns.
  return renderer.render(frame, style, 4, 2, 0);
}

test("person removal is opt-in and can be toggled independently of the preset", () => {
  expect(parseConfig(["--serve"]).removeBackground).toBe(false);
  expect(parseConfig(["--serve", "--remove-background"]).removeBackground).toBe(true);
  expect(getAction("d")).toBe("toggle-background");
});

test("soft edges follow a moving mask, respect crop and mirror, and clear on disable", () => {
  const renderer = new CellRenderer();
  const full = rasterize(render(renderer)).toBuffer("image/png");
  const left = [0, 0, 255, 127, 0, 0, 0, 0];
  const cells = render(renderer, left);
  expect(frameText(cells)).toBe("#   \n#   ");
  const ctx = rasterize(cells).getContext("2d");
  const alpha = (x: number) => ctx.getImageData(x, 12, 1, 1).data[3]!;
  expect(alpha(6)).toBeGreaterThan(245);
  expect(alpha(18)).toBeGreaterThan(100);
  expect(alpha(18)).toBeLessThan(150);
  expect(alpha(46)).toBe(0);
  const flat = rasterize(cells, undefined, "black").getContext("2d");
  expect([...flat.getImageData(46, 12, 1, 1).data]).toEqual([0, 0, 0, 255]);
  const mirrored = render(renderer, left, true);
  expect(frameText(mirrored)).toBe("   #\n   #");
  const row = () => rasterize(cells).getContext("2d").getImageData(0, 12, 48, 1).data.filter((_, i) => i % 4 === 3);
  const right = row();
  expect(right[6]).toBe(0);
  expect(right[41]).toBeGreaterThan(245);
  render(renderer, left.toReversed());
  const moved = row();
  expect(moved).toEqual(right);
  expect(rasterize(render(renderer)).toBuffer("image/png")).toEqual(full);
});

test("history retains moving masks and clears unmasked history on enable", () => {
  const renderer = new CellRenderer();
  const history = new FrameHistory();
  history.add(render(renderer), 0);
  const mask = [0, 0, 255, 255, 0, 0, 0, 0];
  history.add(render(renderer, mask), 100);
  history.add(render(renderer, mask, true), 200);
  expect(history.clip(300).map(f => frameText(f.cells))).toEqual(["##  \n##  ", "  ##\n  ##"]);
});
