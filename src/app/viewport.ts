import { PhotoBooth } from "../ascii/booth.ts";
import { FrameHistory } from "../ascii/history.ts";
import { Renderable, RGBA, type OptimizedBuffer, type RenderContext, type RenderableOptions } from "@opentui/core";
import type { ProcessedFrame } from "../pipeline/shader-pipeline.ts";
import { CellRenderer, type StyledFrame } from "../ascii/render.ts";
import { LABELS, shortcuts, type Preset } from "../ascii/presets.ts";

const red = RGBA.fromHex("#c31434");
const accent = RGBA.fromHex("#00ff88");
const white = RGBA.fromHex("#eeeeff");
const dark = RGBA.fromHex("#17172b");

export class AsciiViewport extends Renderable {
  private currentFrame?: ProcessedFrame;
  readonly history = new FrameHistory();
  private main = new CellRenderer();
  private previews = shortcuts.map(() => new CellRenderer());
  private time = 0;
  private displayed?: StyledFrame;
  recordingSince?: number;
  screenCapture = false;
  private booth?: PhotoBooth;
  private notice = "";
  private noticeUntil = 0;

  get snapshot(): StyledFrame | undefined {
    return this.gallery ? undefined : this.displayed;
  }

  toggleBooth(): void {
    if (this.booth) return this.cancelBooth();
    if (!this.snapshot) {
      this.notify(this.gallery ? "Select a preset before starting photo booth" : "Waiting for a frame");
      return;
    }
    this.booth = new PhotoBooth(performance.now());
    this.noticeUntil = 0;
    this.requestRender();
  }

  cancelBooth(): void {
    if (!this.booth) return;
    this.booth = undefined;
    this.notify("Photo booth cancelled");
  }

  private drawBooth(buffer: OptimizedBuffer, cells: StyledFrame, now: number): void {
    if (!this.booth) return;
    try {
      const path = this.booth.update(cells, now);
      if (path) {
        this.booth = undefined;
        this.notify(`Saved ${path}`);
        return;
      }
      const label = this.booth.label(now).slice(0, this.width);
      buffer.drawText(label, this.x + Math.floor((this.width - label.length) / 2),
        this.y + Math.floor(this.height / 2), dark, accent);
    } catch (error) {
      this.booth = undefined;
      this.notify(`Photo booth failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  notify(message: string): void {
    this.notice = message.replace(/[\x00-\x1f\x7f]/g, " ");
    this.noticeUntil = performance.now() + 3500;
    this.requestRender();
  }

  color: boolean;
  supersample = false;
  ramp = " .:-=+*#%@";
  preset: Preset = "classic";
  gallery = false;

  constructor(ctx: RenderContext, options: RenderableOptions & { color?: boolean }) {
    super(ctx, { ...options, live: true });
    this.color = options.color ?? false;
  }

  setTime(time: number): void {
    this.time = time;
  }

  updateFrame(frame: ProcessedFrame, time: number): void {
    this.currentFrame = frame;
    this.time = time;
  }

  protected override renderSelf(buffer: OptimizedBuffer): void {
    this.displayed = undefined;
    this.drawPreview(buffer);
    const now = performance.now();
    if (this.displayed) {
      this.history.add(this.displayed, now);
      this.drawBooth(buffer, this.displayed, now);
    } else {
      this.history.clear();
    }
    if (performance.now() < this.noticeUntil && this.height > 0) {
      buffer.drawText(this.notice.slice(0, this.width), this.x, this.y + this.height - 1, accent, dark);
    }
    // Draw after the preview, so the source remains visible in fullscreen
    // and gallery mode without becoming part of saved frames.
    if (this.screenCapture && this.height > 0) {
      buffer.drawText("SCREEN 0".slice(0, this.width), this.x, this.y, white, red);
    }
    if (this.recordingSince !== undefined && this.height > 0) {
      const seconds = Math.floor((performance.now() - this.recordingSince) / 1000);
      const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
      const available = this.width - (this.screenCapture ? 9 : 0);
      if (available <= 0) return;
      const label = `REC ${minutes}:${String(seconds % 60).padStart(2, "0")}`.slice(0, available);
      buffer.drawText(label, this.x + this.width - label.length, this.y, white, red);
    }
  }

  private drawPreview(buffer: OptimizedBuffer): void {
    const frame = this.currentFrame;
    if (!frame) return;
    const w = Math.min(this.width, buffer.width - this.x);
    const h = Math.min(this.height, buffer.height - this.y);
    if (!this.gallery) {
      this.displayed = this.main.draw(buffer, frame, this, this.x, this.y, w, h, this.time);
      return;
    }
    const across = w < 65 && h >= 15 ? 2 : 5;
    const down = shortcuts.length / across;
    if (w < across * 3 || h < down * 2) {
      buffer.drawText("Enlarge terminal".slice(0, w), this.x, this.y, white, dark);
      return;
    }
    shortcuts.forEach(({ key, preset }, i) => {
      const col = i % across;
      const row = Math.floor(i / across);
      const x = Math.floor(col * w / across);
      const y = Math.floor(row * h / down);
      const width = Math.floor((col + 1) * w / across) - x;
      const height = Math.floor((row + 1) * h / down) - y - 1;
      this.previews[i]!.draw(buffer, frame, {
        preset, ramp: this.ramp, color: false, supersample: this.supersample,
      }, this.x + x, this.y + y, width, height, this.time);
      const label = ` ${key} ${LABELS[preset]}`.padEnd(width).slice(0, width);
      buffer.drawText(label, this.x + x, this.y + y + height,
        this.preset === preset ? dark : white, this.preset === preset ? accent : dark);
    });
  }
}
