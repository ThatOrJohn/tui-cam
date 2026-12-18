import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../package.json";

function run(flag: string, script?: string) {
  const cwd = mkdtempSync(join(tmpdir(), "tui-cli-"));
  try {
    const binary = join(cwd, "ffmpeg");
    if (script) {
      writeFileSync(binary, "#!/bin/sh\n" + script);
      chmodSync(binary, 0o700);
    }
    const result = Bun.spawnSync([process.execPath, join(import.meta.dir, "index.ts"), flag], {
      cwd, env: { ...process.env, FFMPEG_PATH: binary }, timeout: 8000,
    });
    const out = result.stdout.toString();
    expect(out).not.toContain("\x1b[?1049h");
    return { code: result.exitCode, out, err: result.stderr.toString() };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test("help and version work outside the checkout without FFmpeg or a terminal", () => {
  for (const flag of ["--help", "-h"]) {
    const result = run(flag);
    expect(result.code).toBe(0);
    expect(result.out).toContain("--list-cameras");
    expect(result.out).toContain("--doctor");
  }
  for (const flag of ["--version", "-v"]) {
    expect(run(flag)).toEqual({ code: 0, out: pkg.version + "\n", err: "" });
  }
});

test("camera listing preserves indices, handles ambiguous names and excludes screens and audio", () => {
  const list = run("--list-cameras", `
[ "$*" = "-nostdin -f avfoundation -list_devices true -i " ] || exit 2
cat >&2 <<'END'
AVFoundation video devices:
[0] Capture screen 0
[1] USB
[2] USB
[3] FaceTime HD Camera
AVFoundation audio devices:
[0] Microphone
END
exit 1`);
  expect(list.code).toBe(0);
  expect(list.out).toContain("--camera 3  FaceTime HD Camera");
  expect(list.out).toContain("cannot select uniquely");
  expect(list.out).not.toMatch(/screen|Microphone|--camera 1/);
  expect(run("--list-cameras", 'echo "AVFoundation video devices:" >&2').out).toContain("No webcams");
  expect(run("--list-cameras", 'echo "bad library" >&2; exit 1')).toMatchObject({
    code: 1, err: expect.stringContaining("bad library"),
  });
});

test("doctor probes capabilities without opening inputs and reports actionable failures", () => {
  const script = `case "$2" in
-version) echo 'ffmpeg version test';;
-devices) echo ' D  avfoundation AVFoundation';;
-encoders) printf ' V..... pam\\n V..... gif\\n V..... libx264\\n';;
*) exit 2;;
esac`;
  expect(run("--doctor", script).code).toBe(0);
  const partial = run("--doctor", script.replace("libx264", "libx264rgb").replace("avfoundation", "other"));
  expect(partial.code).toBe(1);
  expect(partial.out).toContain("FAIL AVFoundation");
  expect(partial.out).toContain("FAIL libx264");
  expect(run("--doctor")).toMatchObject({ code: 1, out: expect.stringContaining("FFMPEG_PATH") });
});
