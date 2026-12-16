import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Frame } from "../camera/types.ts";

export type PersonMask = { width: number; height: number; data: Uint8Array };

// One helper per input. Only send the next frame once its predecessor's mask
// has arrived, keeping memory bounded and the silhouette in sync with motion.
export function startSegmentation(width: number, height: number) {
  if (process.platform !== "darwin") throw new Error("Background removal needs Apple Vision on macOS");
  const dir = mkdtempSync(join(tmpdir(), "tui-cam-vision-"));
  const binary = join(dir, "person");
  const proc = (() => {
    try {
      const build = Bun.spawnSync(["/usr/bin/clang", "-O2", "-fobjc-arc", "-framework", "Foundation",
        "-framework", "Vision", "-framework", "CoreGraphics", "-framework", "CoreVideo",
        join(import.meta.dir, "person.m"), "-o", binary]);
      if (!build.success) throw new Error("Background removal needs macOS 12+ and Xcode Command Line Tools: " + build.stderr);
      return Bun.spawn([binary, String(width), String(height)], {
        stdin: "pipe", stdout: "pipe", stderr: "pipe",
      });
    } catch (error) {
      rmSync(dir, { recursive: true, force: true });
      throw error;
    }
  })();
  const errors = proc.stderr.text();
  const reader = proc.stdout.getReader();
  let remaining: Uint8Array = new Uint8Array();
  async function read(length: number) {
    const result = new Uint8Array(length);
    let offset = 0;
    while (offset < length) {
      if (!remaining.length) {
        const next = await reader.read();
        if (next.done) throw new Error((await errors).trim() || `Vision stopped before returning a person mask (exit ${await proc.exited})`);
        remaining = next.value;
      }
      const count = Math.min(remaining.length, length - offset);
      result.set(remaining.subarray(0, count), offset);
      remaining = remaining.subarray(count);
      offset += count;
    }
    return result;
  }
  return {
    async segment(frame: Frame): Promise<PersonMask> {
      if (frame.width !== width || frame.height !== height || frame.data.length !== width * height * 4) {
        throw new Error("Unexpected frame size for background removal");
      }
      proc.stdin.write(new Uint8Array(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength));
      await proc.stdin.flush();
      const header = new DataView((await read(8)).buffer);
      const w = header.getUint32(0, true), h = header.getUint32(4, true);
      if (!w || !h || w * h > 8294400) throw new Error("Invalid Vision mask dimensions");
      const data = await read(w * h);
      // Discard faint confidence noise and keep a smooth, subpixel transition
      // at hair and clothing edges. No temporal blur across moving outlines.
      for (let i = 0; i < data.length; i++) {
        const t = Math.max(0, Math.min(1, (data[i]! - 16) / 223));
        data[i] = Math.round(255 * t * t * (3 - 2 * t));
      }
      return { width: w, height: h, data };
    },
    stop() {
      proc.kill();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
