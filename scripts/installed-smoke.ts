// Run with the formula's bundled Bun, outside the source tree.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = mkdtempSync(join(tmpdir(), "tui-cam-installed-"));
let output = "";
const start = performance.now();
const child = Bun.spawn(["tui-cam", "--mock", "--preset", "thermal", "--gif", "5"], {
  cwd, terminal: { cols: 80, rows: 24, data(_, chunk) {
    output = (output + Buffer.from(chunk).toString()).slice(-4096);
  } },
});
const timeout = setTimeout(() => child.kill("SIGKILL"), 30000);
try {
  assert.equal(await child.exited, 0, "Capture failed or exceeded 30 seconds");
  const seconds = (performance.now() - start) / 1000;
  assert(output.includes("\x1b[?1049l"), "Terminal was not restored");
  const files = readdirSync(cwd).filter(name => name.endsWith(".gif"));
  assert.equal(files.length, 1);
  const probe = Bun.spawnSync(["ffprobe", "-v", "error", "-count_frames", "-show_entries",
    "stream=nb_read_frames,duration", "-of", "json", files[0]!], { cwd });
  assert(probe.success && !probe.stderr.length, probe.stderr.toString());
  const [stream] = JSON.parse(probe.stdout.toString()).streams;
  assert.equal(Number(stream.duration), 5);
  assert(Number(stream.nb_read_frames) > 1);
  console.log(`Saved in ${seconds.toFixed(2)}s, restored terminal and decoded ${stream.nb_read_frames} frames over 5s.`);
} finally {
  clearTimeout(timeout);
  child.terminal!.close();
  rmSync(cwd, { recursive: true, force: true });
}
