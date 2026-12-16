import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig } from "./config.ts";

function run(cwd: string, ...args: string[]) {
  return Bun.spawnSync([process.execPath, join(import.meta.dir, "index.ts"), ...args],
    { cwd, stdin: "ignore", timeout: 5000 });
}

test("export requires one local input, a known format and a valid grid", () => {
  for (const args of [
    ["--export", "a.txt"], ["a", "--export", "a.jpg"], ["a", "--export", "a.gif", "--gif", "1"],
    ["a", "--size", "80x20"], ["a", "--export", "a.png", "--size", "0x1"],
    ["a", "--export", "a.gif", "--fps", "60"],
  ]) expect(() => parseConfig(args)).toThrow();
});

test("headless still exports preserve spacing, honor styling and never overwrite", () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-still-"));
  try {
    writeFileSync(join(dir, "two pixels.ppm"), "P3\n2 1\n255\n0 0 0 255 255 255\n");
    const args = ["two pixels.ppm", "--resolution", "2x1", "--size", "4x2", "--mirror", "--export", "my art.txt"];
    const saved = run(dir, ...args);
    expect(saved.exitCode).toBe(0);
    expect(saved.stdout.toString()).toBe("Saved my art.txt\n");
    expect(saved.stderr.length).toBe(0);
    const collision = run(dir, ...args, "--effect", "invert");
    expect(collision.exitCode).toBe(1);
    expect(collision.stderr.toString()).toContain("already exists");
    expect(readFileSync(join(dir, "my art.txt"), "utf8")).toBe("@@  \n@@  ");
    const failed = run(dir, "my art.txt", "--export", "bad.png");
    expect(failed.exitCode).toBe(1);
    expect(failed.stderr.toString()).toContain("Cannot decode");
    expect(readdirSync(dir).sort()).toEqual(["my art.txt", "two pixels.ppm"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test.skipIf(!Bun.which("ffprobe"))("headless video snapshots and full-length animations use media time", () => {
  const cwd = mkdtempSync(join(tmpdir(), "tui-cam-offline-"));
  try {
    const fixture = Bun.spawnSync([Bun.env.FFMPEG_PATH || "ffmpeg", "-v", "error", "-f", "lavfi",
      "-i", "testsrc2=s=64x32:r=4:d=6", "-c:v", "ffv1", "clip.mkv"], { cwd });
    expect(fixture.exitCode).toBe(0);
    for (const ext of ["gif", "mp4", "png"]) {
      const path = "art." + ext;
      const result = run(cwd, "--preset", "blueprint", "clip.mkv", "--resolution", "64x32",
        "--size", "16x4", "--fps", "5", "--export", path);
      expect(result.exitCode).toBe(0);
      const probe = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries",
        "stream=width,height,nb_frames,duration", "-of", "json", path], { cwd });
      expect(probe.exitCode).toBe(0);
      const [stream] = JSON.parse(probe.stdout.toString()).streams;
      expect([stream.width, stream.height]).toEqual(ext === "gif" ? [96, 48] : [192, 96]);
      if (ext !== "png") {
        expect(Number(stream.nb_frames)).toBe(30);
        expect(Number(stream.duration)).toBeCloseTo(6, 2);
      }
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
