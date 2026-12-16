import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestRenderer } from "@opentui/core/testing";
import { TuiCamApp } from "../app/app.ts";
import { StyledFrame } from "./render.ts";
import * as output from "./text.ts";

test("text preserves Unicode, blank rows and trailing spaces without overwriting files", async () => {
  const cells = new StyledFrame(4, 3);
  cells.glyphs.set(Array.from(" ⣿▀     █   ", glyph => glyph.codePointAt(0)!));
  const text = output.frameText(cells);
  expect(text).toBe(" ⣿▀ \n    \n█   ");
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-"));
  try {
    const now = new Date();
    const first = output.saveText(text, dir, now);
    const second = output.saveText("next", dir, now);
    expect(second).not.toBe(first);
    expect(await Bun.file(first).text()).toBe(text);
    expect(await Bun.file(second).text()).toBe("next");
    expect(() => output.saveText(text, first)).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("T and Y export only displayed cells and recover from failures in fullscreen", async () => {
  const t = await createTestRenderer({ width: 60, height: 20 });
  const app = new TuiCamApp({ targetFps: 24, onAction() {} });
  const copy = spyOn(output, "copyText").mockResolvedValue(undefined);
  const save = spyOn(output, "saveText").mockImplementation(() => { throw new Error("disk full"); });
  try {
    await app.initialize(t.renderer);
    app.updateFrame({ width: 2, height: 4, luminance: new Float32Array(8).fill(1) }, 0);
    t.mockInput.pressKey("9");
    await t.renderOnce();
    t.mockInput.pressKey("y");
    await Promise.resolve();
    await t.renderOnce();
    expect(copy).toHaveBeenCalledWith(Array(19).fill("⣿".repeat(60)).join("\n"));
    expect(t.captureCharFrame()).toContain("Copied text");
    t.mockInput.pressKey("f");
    await t.renderOnce();
    t.mockInput.pressKey("t");
    await t.renderOnce();
    expect(save).toHaveBeenCalledWith(Array(20).fill("⣿".repeat(60)).join("\n"));
    expect(t.captureCharFrame()).toContain("Export failed: disk full");
    t.mockInput.pressKey("TAB");
    await t.renderOnce();
    t.mockInput.pressKey("t");
    await t.renderOnce();
    expect(save).toHaveBeenCalledTimes(1);
    expect(t.captureCharFrame()).toContain("Select a preset");
    t.mockInput.pressKey("c");
    await t.renderOnce();
    expect(t.captureCharFrame()).toStartWith("@".repeat(60));
  } finally {
    copy.mockRestore();
    save.mockRestore();
    app.destroy();
  }
});
