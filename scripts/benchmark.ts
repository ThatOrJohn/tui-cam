import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PRESETS } from "../src/ascii/presets.ts";

const probe = join(import.meta.dir, "benchmark-probe.ts");
const entry = join(import.meta.dir, "../src/index.ts");
const duration = 2500;
const modes = ["preview", "mp4", "obs"] as const;

async function measure(cols: number, rows: number, preset: string, mode: typeof modes[number]) {
  const cwd = mkdtempSync(join(tmpdir(), "tui-cam-bench-"));
  let output = "";
  let ready = false;
  let recording = false;
  const child = Bun.spawn([process.execPath, "--preload", probe, entry, "--mock", "--pattern", "sinewave",
    "--preset", preset, "--fps", "24", ...(mode === "obs" ? ["--serve"] : [])], {
    cwd, terminal: { cols, rows, data(_, bytes) {
      const data = output + Buffer.from(bytes).toString();
      ready ||= data.includes("TUI-CAM");
      recording ||= data.includes("REC ");
      output = data.slice(-300);
    } },
  });
  const term = child.terminal!;
  const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
  let socket: WebSocket | undefined;
  let received = 0;
  async function waitFor(ready: () => boolean) {
    for (let i = 0; i < 150 && child.exitCode === null; i++) {
      if (ready()) return;
      await Bun.sleep(20);
    }
    throw new Error(`Startup failed for ${preset}/${mode}: ${output.slice(-300)}`);
  }
  try {
    await waitFor(() => ready);
    await Bun.sleep(150);
    if (mode === "mp4") {
      term.write("v");
      await waitFor(() => recording);
    }
    if (mode === "obs") {
      const ws = socket = new WebSocket("ws://127.0.0.1:8765/stream", { headers: { Origin: "http://127.0.0.1:8765" } });
      ws.onmessage = () => { received++; ws.send("next"); };
      await waitFor(() => received > 0);
    }
    await Bun.sleep(500);
    received = 0;
    await Bun.sleep(duration);
    const delivered = received;
    term.write("q");
    assert.equal(await child.exited, 0);
    if (mode === "mp4") assert(readdirSync(cwd).some(file => file.endsWith(".mp4")));
    if (mode === "obs") assert(delivered > 1);
    const { samples, peak }: { samples: [number, number][]; peak: number } =
      await Bun.file(join(cwd, "frames.json")).json();
    assert(samples.length > 1, "Expected multiple fresh frames");
    const [end, last] = samples.at(-1)!;
    const window = samples.filter(([at]) => at >= end - duration);
    const [start, first] = window[0]!;
    const intervals = window.slice(1).map(([at], i) => at - window[i]![0]).sort((a, b) => a - b);
    assert(intervals.length && end - start >= duration * 0.8);
    assert(last - first >= intervals.length, "Non-monotonic mock sequence");
    const percentile = (p: number) => intervals[Math.ceil(intervals.length * p) - 1]!.toFixed(2);
    console.log([cols, rows, preset, mode, (intervals.length * 1000 / (end - start)).toFixed(2),
      (peak / 1024).toFixed(1), last - first - intervals.length, percentile(.5), percentile(.95),
      mode === "obs" ? (delivered * 1000 / duration).toFixed(1) : ""].join(","));
  } finally {
    clearTimeout(timer);
    socket?.close();
    if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL");
    term.close();
    rmSync(cwd, { recursive: true, force: true });
  }
}

const grids = [[80, 24], [120, 40], [200, 60]] as const;
const [grid, ...presets] = Bun.argv.slice(2);
const selected = grids.filter(([cols, rows]) => !grid || grid === `${cols}x${rows}`);
assert(selected.length && presets.every(name => PRESETS.some(preset => preset === name)),
  "Usage: bun run benchmark [80x24|120x40|200x60 [preset ...]]");
console.log("cols,rows,preset,mode,fps,peak_rss_mib,dropped,median_ms,p95_ms,stream_fps");
for (const [cols, rows] of selected) {
  for (const preset of PRESETS) {
    if (presets.length && !presets.includes(preset)) continue;
    for (const mode of modes) await measure(cols, rows, preset, mode);
  }
}
