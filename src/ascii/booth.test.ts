import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createTestRenderer } from "@opentui/core/testing";
import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TuiCamApp } from "../app/app.ts";
import { PhotoBooth } from "./booth.ts";
import { StyledFrame } from "./render.ts";
import * as save from "./save.ts";

test("four timed shots preserve reused cells in order and fit resized frames", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-booth-"));
  try {
    const booth = new PhotoBooth(100);
    const cells = new StyledFrame(2, 1);
    cells.glyphs.fill(0x2588);
    expect(booth.label(100)).toContain("1/4 in 3s");
    expect(booth.label(1100)).toContain("1/4 in 2s");
    booth.update(cells, 3099, dir);
    expect(booth.label(3099)).toContain("1/4 in 1s");
    cells.foreground.fill(0xff0000);
    booth.update(cells, 3100, dir);
    cells.foreground.fill(0x00ff00);
    booth.update(cells, 6100, dir);
    cells.foreground.fill(0x0000ff);
    booth.update(cells, 13500, dir);
    expect(booth.label(13500)).toContain("4/4 in 3s");
    expect(readdirSync(dir)).toEqual([]);
    const wide = new StyledFrame(4, 1);
    wide.glyphs.fill(32);
    wide.background.fill(0xffff00);
    const path = booth.update(wide, 16500, dir);
    expect(path).toEndWith(".png");
    booth.update(wide, 20000, dir);
    expect(readdirSync(dir)).toHaveLength(1);
    const image = await loadImage(path!);
    expect([image.width, image.height]).toEqual([56, 176]);
    const ctx = createCanvas(56, 176).getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixel = (y: number) => [...ctx.getImageData(28, y, 1, 1).data];
    expect([28, 68, 108, 148].map(pixel)).toEqual([
      [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 0, 255],
    ]);
    expect(pixel(48)).toEqual([255, 255, 255, 255]);
    expect(pixel(137)).toEqual([0, 0, 0, 255]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("B shows progress, cancels and recovers from a failed strip export", async () => {
  const t = await createTestRenderer({ width: 60, height: 20 });
  const app = new TuiCamApp({ targetFps: 24, onAction() {} });
  const write = spyOn(save, "saveExport").mockReturnValue("strip.png")
    .mockImplementationOnce(() => { throw new Error("disk full"); });
  let now = 100;
  const clock = spyOn(performance, "now").mockImplementation(() => now);
  try {
    await app.initialize(t.renderer);
    app.updateFrame({ width: 1, height: 1, luminance: new Float32Array([1]) }, 0);
    await t.renderOnce();
    t.mockInput.pressKey("b");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("1/4 in 3s");
    expect(app.viewport.snapshot!.glyphs.every(g => g === 64)).toBe(true);
    now += 3000;
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("2/4 in 3s");
    t.mockInput.pressKey("b");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("Photo booth cancelled");
    for (const result of ["Photo booth failed: disk full", "Saved strip.png"]) {
      t.mockInput.pressKey("b");
      for (let i = 0; i < 4; i++) {
        now += 3000;
        await t.renderOnce();
      }
      expect(t.captureCharFrame()).toContain(result);
    }
    expect(write).toHaveBeenCalledTimes(2);
  } finally {
    clock.mockRestore();
    write.mockRestore();
    app.destroy();
  }
});
