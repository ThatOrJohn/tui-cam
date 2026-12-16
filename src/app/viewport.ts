import { Renderable, RGBA, type OptimizedBuffer, type RenderContext, type RenderableOptions } from "@opentui/core";
import type { ProcessedFrame } from "../pipeline/shader-pipeline.ts";
import { CellRenderer } from "../ascii/render.ts";
import { LABELS, shortcuts, type Preset } from "../ascii/presets.ts";

const accent = RGBA.fromHex("#00ff88");
const white = RGBA.fromHex("#eeeeff");
const dark = RGBA.fromHex("#17172b");

export class AsciiViewport extends Renderable {
  private currentFrame?: ProcessedFrame;
  private main = new CellRenderer();
  private previews = shortcuts.map(() => new CellRenderer());
  private time = 0;
  color: boolean;
  supersample = false;
  ramp = " .:-=+*#%@";
  preset: Preset = "classic";
  gallery = false;

  constructor(ctx: RenderContext, options: RenderableOptions & { color?: boolean }) {
    super(ctx, { ...options, live: true });
    this.color = options.color ?? false;
  }

  updateFrame(frame: ProcessedFrame, time: number): void {
    this.currentFrame = frame;
    this.time = time;
  }

  protected override renderSelf(buffer: OptimizedBuffer): void {
    const frame = this.currentFrame;
    if (!frame) return;
    const w = Math.min(this.width, buffer.width - this.x);
    const h = Math.min(this.height, buffer.height - this.y);
    if (!this.gallery) {
      this.main.draw(buffer, frame, this, this.x, this.y, w, h, this.time);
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
