import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig } from "../config.ts";
import { FrameHistory } from "./history.ts";
import { StyledFrame } from "./render.ts";
import { saveGif } from "./gif.ts";

test("timed capture accepts one to five seconds", () => {
  expect(parseConfig(["--gif", "5"]).gifSeconds).toBe(5);
  for (const value of ["0", "6", "-1", "x", "1.5"]) {
    expect(() => parseConfig(["--gif", value])).toThrow("--gif");
  }
  expect(() => parseConfig(["--gif"])).toThrow("--gif");
});

test("rolling history owns sampled cells and clips delayed and paused frames to five seconds", () => {
  const history = new FrameHistory();
  const cells = new StyledFrame(1, 1);
  cells.glyphs[0] = 65;
  history.add(cells, 0);
  cells.glyphs[0] = 66;
  history.add(cells, 123);
  history.add(cells, 840);
  cells.foreground[0] = 1;
  history.add(cells, 1227);
  cells.background[0] = 2;
  history.add(cells, 2000);
  cells.glyphs[0] = 67;
  expect(history.clip(2200).map(f => f.delay)).toEqual([120, 1110, 770, 200]);
  const clip = history.clip(6000);
  expect(clip.map(f => f.delay)).toEqual([230, 770, 4000]);
  expect(clip.map(f => f.cells.glyphs[0])).toEqual([66, 66, 66]);
  expect(clip.map(f => f.cells.background[0])).toEqual([0, 0, 2]);
  history.add(new StyledFrame(2, 1), 6100);
  expect(history.clip(6210).map(f => f.delay)).toEqual([110]);
});

test("high-rate input stays bounded and retains the full window", () => {
  const history = new FrameHistory();
  const cells = new StyledFrame(200, 150);
  for (let t = 0; t < 12000; t += 5) {
    cells.glyphs[0] = t;
    history.add(cells, t);
  }
  const clip = history.clip(12000);
  expect(clip.length * 200 * 150 * 12).toBeLessThanOrEqual(16 * 1024 * 1024);
  expect(clip.reduce((sum, f) => sum + f.delay, 0)).toBe(5000);
  expect(clip[0]!.cells.glyphs[0]).toBeGreaterThan(6800);
});

function delays(bytes: Buffer) {
  expect(bytes.toString("ascii", 0, 6)).toBe("GIF89a");
  expect(bytes.includes(Buffer.from("NETSCAPE2.0\x03\x01\x00\x00\x00"))).toBe(true);
  const result: number[] = [];
  const marker = Buffer.from([0x21, 0xf9, 4]);
  for (let i = bytes.indexOf(marker); i !== -1; i = bytes.indexOf(marker, i + 8)) {
    result.push(bytes.readUInt16LE(i + 4) * 10);
  }
  return result;
}

test("worker writes looping GIFs with distinct frame delays and propagates save failures", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-gif-"));
  try {
    const cells = new StyledFrame(2, 1);
    cells.glyphs.fill(0x2580);
    const frames = [{ cells, delay: 120 }, { cells: new StyledFrame(2, 1), delay: 340 }];
    cells.foreground.fill(0xff0000);
    const file = await saveGif(frames, dir);
    const bytes = Buffer.from(await Bun.file(file).bytes());
    expect(delays(bytes)).toEqual([120, 340]);
    expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([12, 12]);
    await expect(saveGif(frames, file)).rejects.toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test.each([0, 250])("--gif saves once and restores the terminal with %i ms cleanup delay", async (delay) => {
  const cwd = mkdtempSync(join(tmpdir(), "tui-cam-cli-"));
  let output = "";
  // Let more render ticks run between the capture deadline and deferred cleanup.
  const preload = join(cwd, "delay-cleanup.js");
  if (delay) {
    await Bun.write(preload, `globalThis.setImmediate = (fn, ...args) => setTimeout(fn, ${delay}, ...args);`);
  }
  const child = Bun.spawn([process.execPath, ...(delay ? ["--preload", preload] : []), join(import.meta.dir, "../index.ts"),
    "--mock", "--pattern", "sinewave", "--preset", "thermal", "--gif", "1"], {
    cwd, terminal: { cols: 32, rows: 12, data(_, bytes) { output += Buffer.from(bytes).toString(); } },
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), 6000);
  try {
    expect(await child.exited).toBe(0);
    expect(output).toContain("\x1b[?1049l");
    const files = readdirSync(cwd).filter(name => name.endsWith(".gif"));
    expect(files).toHaveLength(1);
    expect(output).toContain("Saved " + files[0]);
    const bytes = Buffer.from(await Bun.file(join(cwd, files[0]!)).bytes());
    const times = delays(bytes);
    expect(times.length).toBeGreaterThan(1);
    expect(times.reduce((a, b) => a + b, 0)).toBe(1000);
  } finally {
    clearTimeout(timer);
    child.terminal!.close();
    rmSync(cwd, { recursive: true, force: true });
  }
}, 8000);
