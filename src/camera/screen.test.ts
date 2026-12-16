import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestRenderer } from "@opentui/core/testing";
import { TuiCamApp } from "../app/app.ts";
import { parseConfig } from "../config.ts";
import { cameraName, requireScreenAccess } from "./avfoundation.ts";
import { FfmpegCamera } from "./ffmpeg-camera.ts";

test("only --screen selects a display, without webcam exposure or conflicting inputs", () => {
  expect(parseConfig([])).toMatchObject({ screen: false, cameraIndex: "default" });
  expect(parseConfig(["--screen", "--fps", "12", "--preset", "thermal"]))
    .toMatchObject({ screen: true, fps: 12, autoExposure: false });
  for (const args of [["--camera", "0"], ["--mock"], ["a.png"], ["--export", "x.gif"], ["--camera-fps", "30"]]) {
    expect(() => parseConfig(["--screen", ...args])).toThrow();
  }
  expect(() => parseConfig(["--camera", "Capture screen 0"])).toThrow("--screen");
});

test("camera selection excludes displays and audio even when no webcam is attached", () => {
  const list = `[AVFoundation @ 0x1] AVFoundation video devices:
[AVFoundation @ 0x1] [0] FaceTime HD Camera
[AVFoundation @ 0x1] [1] Capture screen 0
[AVFoundation @ 0x1] AVFoundation audio devices:
[AVFoundation @ 0x1] [0] Microphone`;
  expect(cameraName("0", list)).toBe("FaceTime HD Camera");
  expect(() => cameraName("1", list)).toThrow("--screen");
  expect(() => cameraName("0", "AVFoundation video devices:\n[0] Capture screen 0")).toThrow("--screen");
  expect(() => cameraName("2", list)).toThrow("unavailable");
});

test("denied screen access gives recovery steps before capture", async () => {
  await expect(requireScreenAccess(async () => false)).rejects.toThrow(/denied.*Screen & System Audio Recording/);
  await requireScreenAccess(async () => true);
});

test("screen input uses a named display, no audio, and keeps late FFmpeg errors", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-screen-"));
  const old = Bun.env.FFMPEG_PATH;
  const path = join(dir, "ffmpeg");
  const camera = new FfmpegCamera(2, 1, 12, "screen");
  try {
    await Bun.write(path, `#!/bin/sh
printf '%s\\n' "$@" > "$0.args"
printf '12345678'
exec 1>&-
echo 'AVFoundation: Operation not permitted' >&2
exit 1
`);
    chmodSync(path, 0o700);
    Bun.env.FFMPEG_PATH = path;
    await camera.start();
    for (let i = 0; i < 100 && camera.isRunning(); i++) await Bun.sleep(10);
    expect(camera.isRunning()).toBe(false);
    const args = (await Bun.file(path + ".args").text()).split("\n");
    expect(args[args.indexOf("-i") + 1]).toBe("Capture screen 0");
    expect(args[args.indexOf("-framerate") + 1]).toBe("12");
    expect(args).toContain("-an");
    expect(camera.getFrame()?.data.length).toBe(8);
    expect(camera.lastError).toContain("permission denied");
    expect(camera.lastError).toContain("Operation not permitted");
    expect(camera.lastError).not.toContain("--camera-fps");
  } finally {
    camera.stop();
    if (old === undefined) delete Bun.env.FFMPEG_PATH;
    else Bun.env.FFMPEG_PATH = old;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("active input is labeled and SCREEN 0 survives fullscreen, pause and gallery outside saved cells", async () => {
  const t = await createTestRenderer({ width: 80, height: 20 });
  const app = new TuiCamApp({ targetFps: 24, onAction() {} });
  try {
    await app.initialize(t.renderer);
    app.updateFrame({ width: 1, height: 1, luminance: new Float32Array([1]) }, 0);
    for (const [source, label] of Object.entries({ cam: "Camera", "mock:bars": "Mock:bars",
      image: "Image", video: "Video", ended: "Video End", screen: "SCREEN 0" })) {
      app.updateStatus({ source });
      await t.renderOnce();
      expect(t.captureCharFrame().trimEnd().split("\n").at(-1)).toContain(label);
    }
    app.updateStatus({ paused: true });
    t.mockInput.pressKey("f");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("SCREEN 0");
    expect(app.viewport.snapshot!.glyphs.every(c => c === 64)).toBe(true);
    t.mockInput.pressKey("TAB");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("SCREEN 0");
  } finally { app.destroy(); }
});
