import { expect, test } from "bun:test";
import { OptimizedBuffer } from "@opentui/core";
import { createTestRenderer } from "@opentui/core/testing";
import { TuiCamApp } from "./app/app.ts";
import { CellRenderer, crop, type Style } from "./ascii/render.ts";
import { shortcuts } from "./ascii/presets.ts";
import { Exposure } from "./pipeline/exposure.ts";
import { parseConfig } from "./config.ts";

test("the browser source is opt-in and requires interactive mode", () => {
  expect(parseConfig([]).serve).toBe(false);
  expect(parseConfig(["--mock", "--serve"]).serve).toBe(true);
  expect(() => parseConfig(["image.png", "--export", "out.png", "--serve"])).toThrow("--serve");
});

test("CLI selects presets and validates input", () => {
  expect(parseConfig(["--preset", "crt", "--fullscreen", "--no-auto-exposure"]))
    .toMatchObject({ preset: "crt", fullscreen: true, autoExposure: false });
  expect(() => parseConfig(["--preset", "xyz"])).toThrow();
  expect(() => parseConfig(["--resolution", "0x10"])).toThrow();
});

test("crop respects 1:2 cells and centers both wide and tall sources", () => {
  expect(crop(640, 360, 80, 20)).toEqual({ step: 8, left: 0, top: 20 });
  expect(crop(640, 360, 40, 40)).toEqual({ step: 4.5, left: 230, top: 0 });
});

test("exposure lifts dim frames without modifying camera buffers", () => {
  const exposure = new Exposure();
  const frame = { width: 1, height: 1, timestamp: 0, data: new Uint8ClampedArray([32, 32, 32, 255]) };
  expect(exposure.apply(frame, true).data[0]).toBe(96);
  expect(frame.data[0]).toBe(32);
  expect(exposure.apply(frame, false).data[0]).toBe(32);
});

const style: Style = { preset: "classic", color: false, supersample: false, ramp: " .#" };

test("all eight Braille dots are sampled independently", () => {
  const buffer = OptimizedBuffer.create(1, 1, "wcwidth");
  try {
    const renderer = new CellRenderer();
    for (const [i, mask] of [1, 8, 2, 16, 4, 32, 64, 128].entries()) {
      const frame = { width: 2, height: 4, luminance: new Float32Array(8) };
      frame.luminance[i] = 1;
      renderer.draw(buffer, frame, { ...style, preset: "braille" }, 0, 0, 1, 1, 0);
      expect(buffer.buffers.char[0]).toBe(0x2800 + mask);
    }
  } finally { buffer.destroy(); }
});

test("ghost persists on pause and fades with video time", () => {
  const buffer = OptimizedBuffer.create(1, 1, "wcwidth");
  try {
    const renderer = new CellRenderer();
    function draw(value: number, time: number) {
      const frame = { width: 1, height: 1, luminance: new Float32Array([value]) };
      renderer.draw(buffer, frame, { ...style, preset: "ghost" }, 0, 0, 1, 1, time);
      return String.fromCharCode(buffer.buffers.char[0]!);
    }
    expect(draw(1, 0)).toBe("#");
    expect(draw(0, 100)).toBe("#");
    expect(draw(0, 100)).toBe("#");
    expect(draw(0, 2000)).toBe(" ");
  } finally { buffer.destroy(); }
});

test("OpenTUI renders ramps, ten distinct styles, gallery, fullscreen and resize", async () => {
  const t = await createTestRenderer({ width: 90, height: 20 });
  const app = new TuiCamApp({ targetFps: 24, onAction() {} });
  try {
    await app.initialize(t.renderer);
    app.updateFrame({ width: 160, height: 80,
      luminance: Float32Array.from({ length: 12800 }, (_, i) => (i % 160) / 159),
    }, 100);
    app.setRamp("ab");
    await t.renderOnce();
    expect(t.captureCharFrame().split("\n")[0]).toMatch(/^a+b+$/);
    t.mockInput.pressKey("f");
    await t.renderOnce();
    expect(app.viewport.height).toBe(20);
    expect(t.captureCharFrame()).not.toContain("TUI-CAM");
    t.mockInput.pressKey("TAB");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("9 Braille HD");
    const results = new Set();
    for (const { key, preset } of shortcuts) {
      t.mockInput.pressKey(key);
      await t.renderOnce();
      expect(app.viewport.preset).toBe(preset);
      expect(app.viewport.gallery).toBe(false);
      results.add(JSON.stringify(t.captureSpans().lines));
    }
    expect(results.size).toBe(10);
    t.resize(50, 16);
    t.mockInput.pressKey("c");
    t.mockInput.pressKey("f");
    await t.renderOnce();
    expect(app.getViewportSize()).toEqual({ width: 50, height: 15 });
    expect(t.captureCharFrame()).toContain("TUI-CAM");
    expect(app.viewport.preset).toBe("classic");
  } finally { app.destroy(); }
});

test("the preview uses both packed colors from the exported half-block grid", () => {
  const buffer = OptimizedBuffer.create(3, 2, "wcwidth");
  try {
    const cells = new CellRenderer().draw(buffer,
      { width: 1, height: 2, luminance: new Float32Array([0, 1]) },
      { ...style, preset: "gameboy" }, 1, 1, 1, 1, 0)!;
    expect(cells.glyphs[0]).toBe(0x2580);
    expect(cells.foreground[0]).toBe(0x0f380f);
    expect(cells.background[0]).toBe(0x9bbc0f);
    expect(buffer.buffers.char[4]).toBe(cells.glyphs[0]!);
    expect(buffer.buffers.fg.slice(16, 20)).toEqual(new Float32Array([15 / 255, 56 / 255, 15 / 255, 1]));
    expect(buffer.buffers.bg.slice(16, 20)).toEqual(new Float32Array([155 / 255, 188 / 255, 15 / 255, 1]));
  } finally { buffer.destroy(); }
});

test("editor adjusts a frozen preview without adding controls to captures", async () => {
  const t = await createTestRenderer({ width: 80, height: 20 });
  const actions: string[] = [];
  const app = new TuiCamApp({ targetFps: 24, onAction: action => actions.push(action) });
  try {
    await app.initialize(t.renderer);
    app.updateFrame({ width: 1, height: 1, luminance: new Float32Array([.22]) }, 0);
    app.setRamp(" .#");
    const { pressKey, pressArrow } = t.mockInput;
    await t.renderOnce();
    expect(app.viewport.snapshot!.glyphs[0]).toBe(32);
    pressKey("a");
    pressArrow("right");
    pressKey("m");
    app.updateStatus({ mirror: true });
    await t.renderOnce();
    const panel = t.captureCharFrame();
    expect(panel).toContain("0.25 EV");
    expect(panel).toMatch(/Mirror +On/);
    expect(panel).not.toContain("Background");
    expect(actions).toEqual(["toggle-mirror"]);
    const cells = app.viewport.snapshot!;
    expect(cells.cols).toBe(80);
    expect(cells.glyphs.every(glyph => glyph === 46)).toBe(true);
    pressArrow("down");
    pressArrow("right");
    await t.renderOnce();
    expect(cells.glyphs[0]).toBe(32);
    pressKey("x");
    pressArrow("down");
    for (let i = 0; i < 30; i++) pressArrow("left");
    await t.renderOnce();
    expect(app.viewport.adjustments.density).toBe(25);
    pressKey("9");
    pressArrow("up");
    pressArrow("up");
    pressArrow("up");
    pressArrow("left");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("Background");
    expect(cells.background[0]).toBe(0x070b17);
    pressKey("x");
    pressKey("ESCAPE");
    await Bun.sleep(80); // OpenTUI waits for a possible escape sequence.
    await t.renderOnce();
    expect(t.captureCharFrame()).not.toContain("Exposure");
    expect(cells.background[0]).toBe(0x080d1a);
    expect(app.viewport.adjustments.density).toBe(100);
    pressKey("a");
    t.resize(20, 5);
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("Background");
    pressKey("TAB");
    await t.renderOnce();
    expect(app.viewport.editor.visible).toBe(false);
  } finally { app.destroy(); }
});

test("density thins the grid and zero motion holds animation while input changes", () => {
  const renderer = new CellRenderer();
  const frame = { width: 1, height: 1, luminance: new Float32Array([1]) };
  const adjustments = { exposure: 0, contrast: 100, density: 50, motion: 0, background: 100 };
  const hacker = { ...style, preset: "hacker", adjustments } as const;
  const grid = renderer.render(frame, { ...style, adjustments }, 100, 4, 0);
  expect(grid.glyphs.filter(g => g === 35).length).toBe(200);
  adjustments.density = 100;
  const initial = renderer.render(frame, hacker, 20, 1, 0).glyphs.slice();
  frame.luminance[0] = 0;
  const frozen = renderer.render(frame, hacker, 20, 1, 900);
  expect(frozen.glyphs).toEqual(initial);
  expect(frozen.foreground[0]).toBe(0);
  adjustments.motion = 100;
  expect(renderer.render(frame, hacker, 20, 1, 990).glyphs).not.toEqual(initial);
});
