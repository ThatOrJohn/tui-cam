import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestRenderer } from "@opentui/core/testing";
import { TuiCamApp } from "../app/app.ts";

test("REC timer stays visible in fullscreen and gallery and out of exported cells", async () => {
  const t = await createTestRenderer({ width: 80, height: 24 });
  const app = new TuiCamApp({ targetFps: 24, onAction() {} });
  try {
    await app.initialize(t.renderer);
    app.updateFrame({ width: 1, height: 1, luminance: new Float32Array([1]) }, 0);
    app.viewport.recordingSince = performance.now() - 65000;
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("REC 01:05");
    expect(app.viewport.snapshot!.glyphs.every(c => c === 64)).toBe(true);
    t.mockInput.pressKey("f");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("REC 01:05");
    expect(t.captureCharFrame()).not.toContain("TUI-CAM");
    t.mockInput.pressKey("TAB");
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("REC 01:05");
    app.viewport.recordingSince = undefined;
    await t.renderOnce();
    expect(t.captureCharFrame()).not.toContain("REC");
  } finally { app.destroy(); }
});

async function session(ffmpeg: string, run: (press: (key: string) => void,
  waitFor: (text: string) => Promise<void>, cwd: string, exited: Promise<number>) => Promise<void>) {
  const cwd = mkdtempSync(join(tmpdir(), "tui-cam-video-"));
  let output = "";
  let restored = false;
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "../index.ts"),
    "--mock", "--pattern", "sinewave", "--preset", "thermal"], {
    cwd, env: { ...process.env, FFMPEG_PATH: ffmpeg },
    terminal: { cols: 80, rows: 20, data(_, bytes) {
      output = (output + Buffer.from(bytes).toString()).slice(-500000);
      restored ||= output.includes("\x1b[?1049l");
    } },
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), 10000);
  async function waitFor(text: string) {
    while (!output.includes(text) && child.exitCode === null && !child.signalCode) await Bun.sleep(20);
    expect(output.includes(text)).toBe(true);
    output = "";
  }
  try {
    await waitFor("TUI-CAM");
    await run(key => child.terminal!.write(key), waitFor, cwd, child.exited);
    expect(await child.exited).toBe(0);
    expect(restored).toBe(true);
    return readdirSync(cwd);
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL");
    child.terminal!.close();
    rmSync(cwd, { recursive: true, force: true });
  }
}

test("missing recording encoder leaves the mock preview and snapshots usable", async () => {
  const files = await session("/missing/tui-cam-ffmpeg", async (press, waitFor) => {
    press("v");
    await waitFor("FFMPEG_PATH");
    press("t");
    await waitFor("Saved");
    press("q");
  });
  expect(files).toHaveLength(1);
  expect(files[0]).toEndWith(".txt");
}, 12000);

const ffmpeg = Bun.which("ffmpeg");
const ffprobe = Bun.which("ffprobe");

test.skipIf(!ffmpeg || !ffprobe)("V and Q both finalize playable H.264 recordings", async () => {
  const files = await session(ffmpeg!, async (press, waitFor, cwd, exited) => {
    for (const stop of ["v", "q"]) {
      press("v");
      await waitFor("REC");
      await Bun.sleep(350);
      press("f");
      await Bun.sleep(300);
      press(stop);
      if (stop === "v") await waitFor("Saved");
      else await exited;
      const file = readdirSync(cwd).sort().at(-1)!;
      expect(file).toEndWith(".mp4");
      const probe = Bun.spawnSync([ffprobe!, "-v", "error", "-count_frames", "-show_entries",
        "stream=codec_name,duration,nb_read_frames,width,height", "-of", "json", join(cwd, file)]);
      expect(probe.exitCode).toBe(0);
      expect(probe.stderr.length).toBe(0);
      const [stream] = JSON.parse(probe.stdout.toString()).streams;
      expect(stream.codec_name).toBe("h264");
      expect(stream.width).toBe(960);
      expect(stream.height).toBe(stop === "v" ? 456 : 480);
      expect(Number(stream.nb_read_frames)).toBeGreaterThan(1);
      expect(Number(stream.duration)).toBeGreaterThan(.5);
    }
  });
  expect(files).toHaveLength(2);
}, 12000);
