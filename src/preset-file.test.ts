import { LABELS, shortcuts } from "./ascii/presets.ts";
import { expect, test } from "bun:test";
import { createTestRenderer } from "@opentui/core/testing";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TuiCamApp } from "./app/app.ts";
import { parseConfig } from "./config.ts";
import { loadPreset, savePreset, type Look } from "./preset-file.ts";

const look: Look = {
  preset: "ghost", palette: [0x010203, 0xabcdef, 0x123456], effect: "invert", ramp: "blocks",
  mirror: true, supersample: true, color: true,
  adjustments: { exposure: -.75, contrast: 130, density: 85, motion: 60, background: 40 },
};

test("save, reopen and recover from an invalid file in the live view", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-looks-"));
  const cwd = process.cwd();
  const t = await createTestRenderer({ width: 88, height: 24 });
  const actions: string[] = [];
  const app = new TuiCamApp({ targetFps: 24, onAction: action => actions.push(action) });
  try {
    process.chdir(dir);
    await app.initialize(t.renderer);
    const view = app.viewport;
    view.applyLook(look);
    app.updateFrame({ width: 1, height: 1, luminance: new Float32Array([.9]) }, 100);
    await t.renderOnce();
    const before = view.snapshot!;
    expect(before.foreground[0]).toBe(0xabcdef);
    async function enter(key: string, text: string) {
      t.mockInput.pressKey(key);
      await t.mockInput.typeText(text, 0);
      t.mockInput.pressEnter();
      await t.renderOnce();
    }
    await enter("k", "quiet blue");
    expect(t.captureCharFrame()).toContain("Saved quiet blue.tui-cam.json");
    const path = "quiet blue.tui-cam.json";
    const data = JSON.parse(readFileSync(path, "utf8"));
    expect(data.palette).toEqual(["#010203", "#abcdef", "#123456"]);
    expect(() => savePreset("../bad", look)).toThrow();
    expect(() => savePreset("quiet blue", { ...look, mirror: false })).toThrow();
    expect(loadPreset(path)).toEqual({ ...look, name: "quiet blue" });
    expect(parseConfig(["--mock", "--preset-file", path])).toMatchObject(look);
    view.applyLook(parseConfig([]));
    await enter("l", "quiet blue");
    expect(view.captureLook()).toEqual(look);
    expect(view.snapshot).toEqual(before);
    writeFileSync("broken.json", JSON.stringify({ ...data, preset: "comic", mirror: false, palette: [] }));
    await enter("l", "broken.json");
    expect(t.captureCharFrame()).toContain("Preset load failed");
    expect(view.captureLook()).toEqual(look);
    expect(view.snapshot).toEqual(before);
    expect(actions).toEqual([]);
    t.mockInput.pressKey("2");
    await t.renderOnce();
    expect(view.preset).toBe("thermal");
    expect(view.snapshot!.glyphs[0]).toBe(0x2580);
    await enter("l", path);
    expect(view.captureLook()).toEqual(look);
  } finally {
    process.chdir(cwd);
    app.destroy();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reject malformed, oversized, unsupported and out-of-range settings", () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-invalid-"));
  try {
    const file = join(dir, "candidate.json");
    const valid = { ...look, version: 1, name: "Test", palette: ["#000000", "#123456", "#ffffff"] };
    expect(() => loadPreset(file)).toThrow();
    expect(() => loadPreset(dir)).toThrow();
    for (const bad of ["{", "null", " ".repeat(17000), ...[
      { version: 2 }, { name: "../outside" }, { effect: "blur" }, { preset: "constructor" },
      { ramp: "fake" }, { mirror: 1 }, { color: "yes" }, { supersample: null }, { screen: true },
      { palette: ["#gggggg", "#123456", "#ffffff"] }, { adjustments: {} },
      { adjustments: { ...look.adjustments, motion: 210 } }, { adjustments: { ...look.adjustments, exposure: .1 } },
    ].map(change => JSON.stringify({ ...valid, ...change }))]) {
      writeFileSync(file, bad);
      expect(() => loadPreset(file)).toThrow();
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Tab browses saved files independently and preserves every built-in shortcut", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-gallery-"));
  const cwd = process.cwd();
  const t = await createTestRenderer({ width: 100, height: 25 });
  const app = new TuiCamApp({ targetFps: 24, onAction() {} });
  try {
    process.chdir(dir);
    await app.initialize(t.renderer);
    const view = app.viewport;
    const source = { width: 2, height: 1, timestamp: 0,
      data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]) };
    app.updateFrame({ width: 2, height: 1, luminance: new Float32Array([0, 1]) }, 0, source);
    const initial = view.captureLook();
    const { pressKey, pressArrow, pressEnter } = t.mockInput;
    pressKey("TAB");
    await t.renderOnce();
    expect(t.captureCharFrame()).not.toContain("Saved");
    pressKey("TAB");
    savePreset("Alpha", { ...initial, effect: "invert" });
    for (let i = 1; i <= 11; i++) savePreset("Blue " + i, look);
    savePreset("Blue 12", { ...initial, effect: "invert", mirror: true });
    writeFileSync("invalid.tui-cam.json", "{");
    writeFileSync("unrelated.json", "null");
    pressKey("TAB");
    await t.renderOnce();
    const screen = t.captureCharFrame();
    expect(screen).toContain("Saved 1/13");
    expect(screen).toContain("1 skipped");
    expect(screen).toContain("> Alpha");
    expect(screen.split("\n").find(line => line.includes("> Alpha"))).toMatch(/@{20} +$/);
    expect(view.snapshot).toBeUndefined();
    pressArrow("up");
    await t.renderOnce();
    const mirrored = t.captureCharFrame();
    expect(mirrored).toContain("> Blue 12");
    expect(mirrored.split("\n").find(line => line.includes("> Blue 12"))).toMatch(/ +@{20,}$/);
    expect(view.captureLook()).toEqual(initial);
    pressKey("TAB");
    await t.renderOnce();
    expect(view.captureLook()).toEqual(initial);
    expect(view.snapshot!.glyphs[0]).toBe(32);
    t.resize(32, 6);
    pressKey("TAB");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("Alpha");
    pressKey("TAB");
    t.resize(48, 17);
    pressKey("TAB");
    pressArrow("down");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("> Blue 1 ");
    pressEnter();
    await t.renderOnce();
    expect(view.gallery).toBe(false);
    expect(view.captureLook()).toEqual(look);
    t.resize(100, 25);
    for (const { key, preset } of shortcuts) {
      pressKey("TAB");
      await t.renderOnce();
      expect(t.captureCharFrame()).toContain(`${key} ${LABELS[preset]}`);
      pressArrow("right");
      pressKey(key);
      await t.renderOnce();
      expect(view.gallery).toBe(false);
      expect(view.preset).toBe(preset);
    }
  } finally {
    process.chdir(cwd);
    app.destroy();
    rmSync(dir, { recursive: true, force: true });
  }
});
