import { cameraName, screenHint } from "./avfoundation.ts";
import type { Frame, CameraSource } from "./types.ts";

export class FfmpegCamera implements CameraSource {
  private width: number;
  private height: number;
  private fps: number;
  private startupTimer?: ReturnType<typeof setTimeout>;
  private running = false;
  private frame: Frame | null = null;
  private proc: ReturnType<typeof Bun.spawn> | null = null;
  private readerDone = false;
  private stderr = "";

  get lastError(): string {
    const detail = this.stderr.trim();
    if (/library not loaded|error while loading shared libraries|symbol not found|dyld\[|dyld:/i.test(detail)) {
      return `FFmpeg could not load a dependency. Reinstall FFmpeg or set FFMPEG_PATH to a working binary.\n${detail}`;
    }
    if (this.source === "screen") {
      const cause = /denied|not authorized|not permitted|permission/i.test(detail)
        ? "Screen recording permission denied."
        : "Screen capture stopped. Check that display 0 is available and FFmpeg supports AVFoundation.";
      return `${cause} ${screenHint}\n${detail}`.trim();
    }
    if (/frame\s*rate.*(?:not supported|unsupported)|unsupported frame\s*rate/i.test(detail)) {
      const rates = Array.from(detail.matchAll(/@\[[\d.]+\s+([\d.]+)\]fps/g), m => Number(m[1]));
      const rate = rates.find(value => value > 0 && value !== this.cameraFps);
      const hint = rate ? `Try --camera-fps ${rate}.` : "Set --camera-fps to a supported camera rate.";
      return `Camera does not support ${this.cameraFps} fps. ${hint}\n${detail}`;
    }
    return detail || "FFmpeg stopped. Check the camera and FFMPEG_PATH.";
  }

  // Double-buffered frame data to avoid per-frame allocation
  private frameBufA: Uint8ClampedArray;
  private frameBufB: Uint8ClampedArray;
  private useA = true;

  constructor(width: number, height: number, fps: number, private readonly source: "screen" | "camera" = "camera",
              private readonly cameraIndex = "default", private readonly cameraFps = 30) {
    this.width = width;
    this.height = height;
    this.fps = fps;

    const frameSize = width * height * 4;
    this.frameBufA = new Uint8ClampedArray(frameSize);
    this.frameBufB = new Uint8ClampedArray(frameSize);
  }

  async start(): Promise<void> {
    const { width, height, fps, cameraIndex } = this;

    const screen = this.source === "screen";
    const binary = Bun.env.FFMPEG_PATH || "ffmpeg";
    let device = screen ? "Capture screen 0" : "default";
    if (!screen && cameraIndex !== "default") {
      // FFmpeg exits nonzero even for successful -list_devices queries.
      let listing: string;
      try {
        const list = Bun.spawnSync([binary, "-f", "avfoundation", "-list_devices", "true", "-i", ""],
          { stdin: "ignore", timeout: 5000 });
        listing = list.stderr.toString();
      } catch (error) {
        throw new Error(`Cannot list cameras. Check FFMPEG_PATH. ${error}`);
      }
      device = cameraName(cameraIndex, listing);
    }

    // Scale to exact output dimensions via ffmpeg's scale filter.
    // This lets the webcam capture at its native resolution and avfoundation
    // won't reject an unsupported video_size.
    const args = [
      binary, "-nostdin",
      // input flags -> minimize latency
      "-fflags", "nobuffer",
      "-flags", "low_delay",
      "-strict", "experimental",
      // buffer tuning
      "-probesize", "32",
      "-analyzeduration", "0",
      "-f", "avfoundation",
      // AVFoundation requires a hardware mode even when rendering at a lower rate.
      "-framerate", String(screen ? fps : this.cameraFps),
      "-i", device, "-an",
      "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,format=rgba,crop=${width}:${height}`,
      "-pix_fmt", "rgba",
      "-r", String(fps), // Output rate for the terminal
      "-f", "rawvideo",
      "-v", "error",
      "pipe:1",
    ];

    try {
      this.proc = Bun.spawn(args, {
        stdout: "pipe",
        stderr: "pipe",
      });
    } catch (cause) {
      throw new Error(`Cannot start FFmpeg. Install FFmpeg or set FFMPEG_PATH to an executable binary.\n${cause}`);
    }

    this.running = true;
    this.readerDone = false;

    this.stderr = "";
    if (screen) {
      this.startupTimer = setTimeout(() => {
        if (this.frame || this.readerDone) return;
        this.stderr += "\nNo screen frames received within 10 seconds.";
        this.proc?.kill("SIGKILL");
      }, 10000);
    }
    // stdout can close before the final diagnostic arrives on stderr.
    void Promise.all([this.readFrames(), this.readStderr()]).then(() => {
      clearTimeout(this.startupTimer);
      this.readerDone = true;
    });
  }

  private async readFrames(): Promise<void> {
    const proc = this.proc;
    if (!proc?.stdout || typeof proc.stdout === "number") return;

    const frameSize = this.width * this.height * 4;
    let buffer = new Uint8Array(frameSize * 2);
    let offset = 0;

    const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader();

    try {
      while (this.running) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;

        // Grow buffer if needed
        if (offset + value.length > buffer.length) {
          const newBuf = new Uint8Array(Math.max(buffer.length * 2, offset + value.length));
          newBuf.set(buffer.subarray(0, offset));
          buffer = newBuf;
        }

        buffer.set(value, offset);
        offset += value.length;

        // Extract complete frames
        // Efficiently handle frame backlog: only process the MOST RECENT complete frame
        const numFrames = Math.floor(offset / frameSize);
        
        if (numFrames > 0) {
          // Calculate where the last complete frame starts
          const lastFrameStart = (numFrames - 1) * frameSize;
          
          if (numFrames > 1) {
            this.droppedFrames += (numFrames - 1);
          }

          // Swap double buffer: write into the inactive buffer
          const frameData = this.useA ? this.frameBufA : this.frameBufB;
          this.useA = !this.useA;
          
          // Copy only the most recent frame
          frameData.set(buffer.subarray(lastFrameStart, lastFrameStart + frameSize));
          
          if (!this.frame) clearTimeout(this.startupTimer);
          this.frame = {
            width: this.width,
            height: this.height,
            data: frameData,
            timestamp: performance.now(),
          };

          // Shift remaining partial data to the start of the buffer
          // We consume 'numFrames * frameSize' bytes
          const consumed = numFrames * frameSize;
          buffer.copyWithin(0, consumed, offset);
          offset -= consumed;
        }
      }
    } catch {
      // Stream closed
    }
  }

  private async readStderr(): Promise<void> {
    const proc = this.proc;
    if (!proc?.stderr || typeof proc.stderr === "number") return;

    const reader = (proc.stderr as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();

    try {
      while (this.running) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          // Retain the initial cause as well as the end of long mode lists.
          this.stderr += decoder.decode(value, { stream: true });
          if (this.stderr.length > 8192) {
            this.stderr = this.stderr.slice(0, 4096) + "\n...\n" + this.stderr.slice(-4000);
          }
        }
      }
    } catch {
      // Stream closed
    }
  }

  stop(): void {
    clearTimeout(this.startupTimer);
    this.running = false;
    if (this.proc) {
      this.proc.kill("SIGKILL");
      this.proc = null;
    }
  }

  getFrame(): Frame | null {
    return this.frame;
  }

  isRunning(): boolean {
    return this.running && !this.readerDone;
  }

  // Debug stats
  private droppedFrames = 0;
  
  getDebugStats(): string {
    return `dropped:${this.droppedFrames}`;
  }
}
