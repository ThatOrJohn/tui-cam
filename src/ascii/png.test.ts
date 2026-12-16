import { createTestRenderer } from "@opentui/core/testing";
import { TuiCamApp } from "../app/app.ts";
import * as png from "./png.ts";
import { expect, spyOn, test } from "bun:test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CellRenderer, StyledFrame } from "./render.ts";
import { rasterize, savePng } from "./png.ts";

test("saved PNG preserves the preview's half-block colors and square source pixels", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-png-"));
  try {
    const cells = new CellRenderer().render(
      { width: 2, height: 2, luminance: new Float32Array([0, 1, 1, 0]) },
      { preset: "gameboy", ramp: " #", color: false, supersample: false }, 2, 1, 0);
    const now = new Date();
    const path = savePng(cells, dir, now);
    expect(savePng(cells, dir, now)).not.toBe(path);
    const image = await loadImage(path);
    expect([image.width, image.height]).toEqual([24, 24]);
    const ctx = createCanvas(24, 24).getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, 24, 24).data;
    const dark = [15, 56, 15, 255];
    const light = [155, 188, 15, 255];
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        const i = (y * 24 + x) * 4;
        expect([...pixels.slice(i, i + 4)]).toEqual((x < 12) === (y < 12) ? dark : light);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Braille dots land at the centers of the eight preview samples", () => {
  const cells = new StyledFrame(8, 1);
  cells.foreground.fill(0xffffff);
  cells.glyphs.set([..."⠁⠈⠂⠐⠄⠠⡀⢀"].map(c => c.charCodeAt(0)));
  const ctx = rasterize(cells).getContext("2d");
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const x = i * 12 + (j % 2) * 6 + 3;
      const y = Math.floor(j / 2) * 6 + 3;
      expect(ctx.getImageData(x, y, 1, 1).data[0]).toBe(i === j ? 255 : 0);
    }
  }
});

test("text glyphs use the ink color and shade ramps increase coverage", () => {
  const cells = new StyledFrame(6, 1);
  cells.foreground.fill(0xff0000);
  cells.glyphs.set([..." ░▒▓█@"].map(c => c.charCodeAt(0)));
  const ctx = rasterize(cells).getContext("2d");
  const coverage = Array.from(cells.glyphs, (_, i) =>
    ctx.getImageData(i * 12, 0, 12, 24).data.filter((v, k) => k % 4 === 0 && v > 0).length);
  expect(coverage.slice(0, 5)).toEqual([0, 72, 144, 216, 288]);
  expect(coverage[5]).toBeGreaterThan(0);
  expect(coverage[5]).toBeLessThan(288);
});

test("I reports PNG errors and can retry without capturing messages or the status bar", async () => {
  const t = await createTestRenderer({ width: 60, height: 20 });
  const app = new TuiCamApp({ targetFps: 24, onAction() {} });
  const save = spyOn(png, "savePng").mockReturnValue("retry.png")
    .mockImplementationOnce(() => { throw new Error("disk full"); });
  try {
    await app.initialize(t.renderer);
    app.updateFrame({ width: 1, height: 1, luminance: new Float32Array([1]) }, 0);
    await t.renderOnce();
    t.mockInput.pressKey("i");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("Export failed: disk full");
    t.mockInput.pressKey("i");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("Saved retry.png");
    const cells = save.mock.calls[1]![0];
    expect([cells.cols, cells.rows]).toEqual([60, 19]);
    expect(cells.glyphs.every(g => g === 64)).toBe(true);
    t.mockInput.pressKey("TAB");
    await t.renderOnce();
    t.mockInput.pressKey("i");
    expect(save).toHaveBeenCalledTimes(2);
  } finally {
    save.mockRestore();
    app.destroy();
  }
});
