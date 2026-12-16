import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig } from "../config.ts";
import { FileSource } from "./file-source.ts";

test("file arguments work among options and cannot select multiple sources", () => {
  expect(parseConfig(["--preset", "thermal", "my clip.mp4", "--color"])).toMatchObject({
    input: "my clip.mp4", preset: "thermal", color: true,
  });
  expect(parseConfig(["--", "-portrait.jpg"]).input).toBe("-portrait.jpg");
  for (const args of [["a", "b"], ["a", "--mock"], ["--camera", "1", "a"], ["--fps", "0"]]) {
    expect(() => parseConfig(args)).toThrow();
  }
});

async function waitUntil(check: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await Bun.sleep(10);
  }
  throw new Error("Timed out waiting for decoder");
}

test("still input stays available without stretching or advancing at 60 fps", async () => {
  const source = new FileSource(join(import.meta.dir, "../../screenshots/live.png"), 64, 36, 60);
  try {
    await source.start();
    const first = source.getFrame(0)!;
    expect(first.width).toBeLessThan(64);
    expect(first.height).toBe(36);
    expect(first.data.length).toBe(first.width * first.height * 4);
    await waitUntil(() => source.still);
    expect(source.getFrame(50000)).toBe(first);
    expect(source.isRunning()).toBe(true);
  } finally {
    source.stop();
  }
  expect(source.isRunning()).toBe(false);
});

test("local video follows media time, pauses, holds its last frame and replays", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-media-"));
  const path = join(dir, "two colors.mkv");
  const source = new FileSource(path, 32, 16, 4);
  try {
    const fixture = Bun.spawnSync([Bun.env.FFMPEG_PATH || "ffmpeg", "-v", "error",
      "-f", "lavfi", "-i", "color=red:s=32x16:r=2:d=1",
      "-f", "lavfi", "-i", "color=blue:s=32x16:r=2:d=1",
      "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0", "-c:v", "ffv1", path]);
    expect(fixture.exitCode).toBe(0);
    await source.start();
    expect(source.getFrame(100)!.data[0]).toBeGreaterThan(240);
    source.setPaused(true, 500);
    await waitUntil(() => source.getFrame(9000)?.timestamp === 250);
    source.setPaused(false, 9500);
    await waitUntil(() => source.getFrame(10099)?.timestamp === 750);
    expect(source.getFrame(10099)!.data[0]).toBeGreaterThan(240);
    await waitUntil(() => source.getFrame(10100)?.timestamp === 1000);
    expect(source.getFrame(10100)!.data[2]).toBeGreaterThan(240);
    await waitUntil(() => {
      source.getFrame(12000);
      return source.ended;
    });
    expect(source.getFrame(20000)?.timestamp).toBe(1750);
    source.stop();
    await source.start();
    expect(source.getFrame(30000)?.timestamp).toBe(0);
    expect(source.ended).toBe(false);
  } finally {
    source.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing and undecodable files fail without a webcam fallback", async () => {
  const source = new FileSource(import.meta.path, 32, 16, 24);
  try {
    await expect(source.start()).rejects.toThrow("Cannot decode");
    await expect(new FileSource(import.meta.path + ".missing", 32, 16, 24).start()).rejects.toThrow("ENOENT");
  } finally {
    source.stop();
  }
});
