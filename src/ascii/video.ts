import { chmodSync, linkSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { StyledFrame } from "./render.ts";
import { createExport } from "./save.ts";

type Raster = { width: number; height: number; pixels: ArrayBuffer };

function render(worker: Worker, cells: StyledFrame): Promise<Raster> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => typeof data === "string" ? reject(new Error(data)) : resolve(data);
    worker.onerror = event => reject(new Error(event.message || "Video renderer failed"));
    worker.postMessage(cells);
  });
}

export function encoder(path: string, fps: number, { width, height }: Pick<Raster, "width" | "height">) {
  // A palette per frame keeps GIF conversion streaming even for long videos.
  const options = path.endsWith(".gif")
    ? ["-filter_complex", "split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=new=1", "-loop", "0"]
    : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p"];
  try {
    return Bun.spawn([
      Bun.env.FFMPEG_PATH || "ffmpeg", "-v", "error", "-nostdin", "-n",
      "-f", "rawvideo", "-pixel_format", "rgba", "-video_size", `${width}x${height}`,
      "-framerate", String(fps), "-i", "pipe:0", "-an", ...options, path,
    ], { stdin: "pipe", stdout: "ignore", stderr: "pipe" });
  } catch {
    throw new Error("Install FFmpeg with libx264 or set FFMPEG_PATH");
  }
}

export class VideoRecording {
  readonly started = performance.now();
  readonly done: Promise<string>;
  private ended?: number;
  private killTimer?: ReturnType<typeof setTimeout>;
  private proc?: ReturnType<typeof encoder>;

  constructor(first: StyledFrame, snapshot: () => StyledFrame | undefined, fps: number, directory = ".") {
    this.done = this.record(first, snapshot, Math.max(1, Math.min(30, fps || 24)), directory);
  }

  stop() {
    if (this.ended !== undefined) return;
    this.ended = performance.now();
    this.killTimer = setTimeout(() => this.proc?.kill("SIGKILL"), 10000);
  }

  private async record(first: StyledFrame, snapshot: () => StyledFrame | undefined, fps: number, directory: string) {
    const date = new Date();
    const temp = mkdtempSync(join(directory, ".tui-cam-"));
    const file = join(temp, "video.mp4");
    let worker: Worker | undefined;
    try {
      worker = new Worker(new URL("./video-worker.ts", import.meta.url));
      let frame = await render(worker, first);
      const proc = this.proc = encoder(file, fps, frame);
      const stderr = proc.stderr.text();
      let written = 0;
      try {
        // Keep only one raster in flight. Repeat the last image when rendering
        // falls behind or the gallery is open, preserving wall-clock duration.
        while (true) {
          const target = Math.max(1, Math.ceil(((this.ended ?? performance.now()) - this.started) * fps / 1000));
          while (written < target) {
            if (proc.exitCode !== null || proc.signalCode) throw new Error("FFmpeg stopped");
            proc.stdin.write(new Uint8Array(frame.pixels));
            await proc.stdin.flush();
            written++;
          }
          if (this.ended !== undefined && written >= Math.ceil((this.ended - this.started) * fps / 1000)) break;
          const wait = this.started + written * 1000 / fps - performance.now();
          if (wait > 0) await Bun.sleep(wait);
          const next = this.ended === undefined && snapshot();
          if (next) frame = await render(worker, next);
        }
        await proc.stdin.end();
      } catch (error) {
        proc.kill();
        const detail = (await stderr).trim();
        throw new Error(detail || `FFmpeg recording stopped. Check FFMPEG_PATH and libx264. ${error}`);
      }
      const code = await proc.exited;
      const detail = (await stderr).trim();
      if (code !== 0 || !statSync(file).size) throw new Error(detail || "FFmpeg failed to finish MP4");
      chmodSync(file, 0o600);
      return createExport("mp4", directory, date, path => linkSync(file, path));
    } finally {
      clearTimeout(this.killTimer);
      worker?.terminate();
      rmSync(temp, { recursive: true, force: true });
    }
  }
}
