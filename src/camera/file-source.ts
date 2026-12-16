import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { CameraSource, Frame } from "./types.ts";

function decode(path: string, width: number, height: number, fps: number, firstOnly: boolean) {
  try {
    // PAM carries the scaled dimensions, including automatic rotation, without a probe process.
    // The fps filter can duplicate a single image at high display rates.
    const still = /\.(png|jpe?g|bmp|tiff?|webp|avif|heic|ppm|pgm)$/i.test(path);
    const timing = still || firstOnly ? "" : `setpts=PTS-STARTPTS,fps=${fps}:eof_action=pass,`;
    return Bun.spawn([
      Bun.env.FFMPEG_PATH || "ffmpeg", "-nostdin", "-v", "error", "-xerror",
      "-protocol_whitelist", "file", "-i", resolve(path), "-map", "0:V:0", "-an",
      ...(still || firstOnly ? ["-frames:v", "1"] : []),
      "-vf", `${timing}scale=${width}:${height}:force_original_aspect_ratio=decrease`,
      "-pix_fmt", "rgba", "-c:v", "pam", "-f", "image2pipe", "pipe:1",
    ], { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  } catch {
    throw new Error("Cannot start FFmpeg. Install FFmpeg or set FFMPEG_PATH.");
  }
}

// Pipe chunks may split either the short ASCII header or the RGBA payload.
async function* frames(stream: ReadableStream<Uint8Array>, fps: number) {
  let header = "";
  let frame: Frame | undefined;
  let offset = 0;
  let index = 0;
  for await (const chunk of stream) {
    let pos = 0;
    while (pos < chunk.length) {
      if (!frame) {
        header += String.fromCharCode(chunk[pos++]!);
        if (header.length > 256) throw new Error("Invalid FFmpeg image header");
        if (!header.endsWith("ENDHDR\n")) continue;
        const match = /^P7\nWIDTH (\d+)\nHEIGHT (\d+)\nDEPTH 4\nMAXVAL 255\n/.exec(header);
        if (!match) throw new Error("Expected RGBA frames from FFmpeg");
        const width = Number(match[1]), height = Number(match[2]);
        if (!width || !height || width * height > 8294400) throw new Error("Invalid decoded size");
        frame = { width, height, timestamp: index++ * 1000 / fps, data: new Uint8ClampedArray(width * height * 4) };
        header = "";
        offset = 0;
      }
      const count = Math.min(chunk.length - pos, frame.data.length - offset);
      frame.data.set(chunk.subarray(pos, pos + count), offset);
      offset += count;
      pos += count;
      if (offset === frame.data.length) {
        yield frame;
        frame = undefined;
      }
    }
  }
  if (frame || header) throw new Error("Incomplete frame from FFmpeg");
}

// Both playback and offline conversion pull from the same decoder. Closing
// the iterator early also stops FFmpeg if the consumer fails.
export async function openFile(path: string, width: number, height: number, fps: number, firstOnly = false) {
  if (!(await stat(path)).isFile()) throw new Error(`Expected a local file: ${path}`);
  const proc = decode(path, width, height, fps, firstOnly);
  const errors = (async () => {
    let detail = "";
    for await (const bytes of proc.stderr) detail = (detail + Buffer.from(bytes).toString()).slice(-4096);
    return detail.trim();
  })();
  async function* read() {
    let seen = false;
    try {
      for await (const frame of frames(proc.stdout, fps)) {
        seen = true;
        yield frame;
      }
      const code = await proc.exited;
      const detail = await errors;
      if (!seen || code !== 0) throw new Error(`Cannot decode ${path}: ${detail || (seen ? "FFmpeg decoding failed" : "No video or image frames")}`);
    } finally {
      if (proc.exitCode === null && !proc.signalCode) proc.kill("SIGKILL");
    }
  }
  return { proc, input: read() };
}

export class FileSource implements CameraSource {
  private proc?: ReturnType<typeof decode>;
  private queue: Frame[] = [];
  private wake?: () => void;
  private current?: Frame;
  private origin?: number;
  private pausedAt?: number;
  private eof = false;
  lastError?: string;

  constructor(private path: string, private width: number, private height: number, private fps: number) {}

  async start() {
    const { proc, input } = await openFile(this.path, this.width, this.height, this.fps);
    this.proc = proc;
    const first = await input.next();
    if (first.done) throw new Error("No frames");
    this.current = first.value;
    this.origin = this.pausedAt = undefined;
    this.eof = false;
    this.lastError = undefined;

    // Stop draining the pipe when paused or ahead of playback. Never load a whole movie.
    const fill = async () => {
      for await (const frame of input) {
        if (this.proc !== proc) return;
        this.queue.push(frame);
        if (this.queue.length >= 3) await new Promise<void>(resume => this.wake = resume);
      }
      if (this.proc !== proc) return;
      this.eof = true;
    };
    void fill().catch(error => {
      if (this.proc === proc) this.lastError = String(error);
    });
  }

  get dimensions() { return { width: this.current!.width, height: this.current!.height }; }

  get ended() { return this.eof && !this.queue.length; }
  get still() { return this.ended && this.current?.timestamp === 0; }

  setPaused(paused: boolean, now = performance.now()) {
    if (paused) this.pausedAt ??= now;
    else if (this.pausedAt !== undefined) {
      if (this.origin !== undefined) this.origin += now - this.pausedAt;
      this.pausedAt = undefined;
    }
  }

  getFrame(now = performance.now()) {
    const time = this.pausedAt ?? now;
    this.origin ??= time;
    while (this.queue.length && this.queue[0]!.timestamp <= time - this.origin) {
      this.current = this.queue.shift();
      this.wake?.();
      this.wake = undefined;
    }
    return this.current ?? null;
  }

  isRunning() { return !!this.proc && !this.lastError; }

  stop() {
    if (this.proc?.exitCode === null) this.proc.kill("SIGKILL");
    this.proc = undefined;
    this.wake?.();
    this.wake = undefined;
    this.eof = false;
    this.current = undefined;
    this.queue = [];
  }
}
