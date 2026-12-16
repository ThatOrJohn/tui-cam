import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function startupFailure(script?: string) {
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-"));
  const path = join(dir, "ffmpeg");
  try {
    if (script) {
      await Bun.write(path, `#!/bin/sh\n${script}\nexit 1\n`);
      chmodSync(path, 0o700);
    }
    let output = "";
    const child = Bun.spawn([process.execPath, "src/index.ts", "--camera-fps", "24"], {
      cwd: join(import.meta.dir, "../.."),
      env: { ...process.env, FFMPEG_PATH: path },
      terminal: {
        cols: 100, rows: 30,
        data(_, bytes) { output += Buffer.from(bytes).toString(); },
      },
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
    try {
      expect(await child.exited).toBe(1);
      expect(output).toContain("\x1b[?1049l");
      expect(output).toContain("tui-cam:");
      return output;
    } finally {
      clearTimeout(timer);
      child.terminal!.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("missing FFmpeg points to the executable override", async () => {
  expect(await startupFailure()).toContain("FFMPEG_PATH");
});

test("a broken FFmpeg dependency preserves late stderr and suggests a fix", async () => {
  const output = await startupFailure(`
    exec 1>&-
    sleep 0.2
    echo 'dyld[123]: Library not loaded: libexample.dylib' >&2
  `);
  expect(output).toContain("libexample.dylib");
  expect(output).toContain("FFMPEG_PATH");
});

test("unsupported capture rate suggests an advertised AVFoundation mode", async () => {
  const output = await startupFailure(`
    echo 'Selected framerate (24.000000) is not supported by the device.' >&2
    echo '1280x720@[30.000000 30.000000]fps' >&2
  `);
  expect(output).toContain("--camera-fps 30");
});
