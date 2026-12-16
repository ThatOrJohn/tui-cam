import { readdirSync } from "node:fs";
import { RGBA, type OptimizedBuffer } from "@opentui/core";
import { LABELS } from "../ascii/presets.ts";
import { getRamp } from "../ascii/ramps.ts";
import { CellRenderer } from "../ascii/render.ts";
import type { Frame } from "../camera/types.ts";
import { CpuShaderPipeline, type ProcessedFrame } from "../pipeline/shader-pipeline.ts";
import { loadPreset } from "../preset-file.ts";

const dark = RGBA.fromHex("#17172b");
const white = RGBA.fromHex("#eeeeff");
const accent = RGBA.fromHex("#00ff88");

export class SavedGallery {
  private entries: ReturnType<typeof loadPreset>[] = [];
  private index = 0;
  private skipped = 0;
  private unavailable = false;
  private preview = new CellRenderer();
  private pipeline?: CpuShaderPipeline;
  private source?: Frame;
  private processed?: ProcessedFrame;

  constructor() {
    // Take one validated snapshot per visit. Enter applies exactly the previewed data.
    let files: string[];
    try {
      files = readdirSync(".", { withFileTypes: true })
        .filter(file => file.isFile() && /\.tui-cam\.json$/i.test(file.name))
        .map(file => file.name).sort();
    } catch {
      this.unavailable = true;
      return;
    }
    for (const file of files) {
      try {
        this.entries.push(loadPreset(file));
      } catch {
        this.skipped++;
      }
    }
    this.entries.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  }

  get selected() {
    return this.entries[this.index];
  }

  move(delta: number) {
    const count = this.entries.length;
    if (count < 2) return;
    this.index = (this.index + delta + count) % count;
    this.preview = new CellRenderer();
    this.processed = undefined;
  }

  // Reserve at least one preview row and one label per built-in grid row.
  height(available: number) {
    if (available <= 0) return 0;
    if (!this.selected) return this.skipped || this.unavailable ? 1 : 0;
    return Math.min(available, 6, Math.max(4, this.entries.length + 1));
  }

  draw(buffer: OptimizedBuffer, x: number, y: number, w: number, h: number,
       time: number, frame: ProcessedFrame, source?: Frame) {
    const look = this.selected;
    const skipped = this.skipped ? `  ${this.skipped} skipped` : "";
    if (!look || h === 1) {
      const line = this.unavailable ? " Cannot read saved presets" :
        look ? ` Saved ↔ ${look.name}  Enter` : ` Saved presets ·${skipped}`;
      buffer.drawText(line.padEnd(w).slice(0, w), x, y, accent, dark);
      return;
    }
    const hint = w < 38 ? "↑↓ Enter" : "↑↓ Browse  Enter Apply";
    const title = ` Saved ${this.index + 1}/${this.entries.length}  ${hint}${skipped}`;
    buffer.drawText(title.padEnd(w).slice(0, w), x, y, accent, dark);
    const listWidth = w < 29 ? w : Math.max(20, Math.floor(w * .55));
    const rows = h - 1;
    const first = Math.max(0, Math.min(this.index - Math.floor(rows / 2), this.entries.length - rows));
    for (let row = 0; row < rows; row++) {
      const entry = this.entries[first + row];
      const active = first + row === this.index;
      let text = "";
      if (entry) {
        const name = entry.name.length > listWidth - 3 ?
          entry.name.slice(0, listWidth - 9) + "…" + entry.name.slice(-5) : entry.name;
        const label = LABELS[entry.preset];
        const suffix = name.length + label.length + 6 <= listWidth ? ` · ${label}` : "";
        text = ` ${active ? ">" : " "} ${name}${suffix}`;
      }
      buffer.drawText(text.padEnd(listWidth).slice(0, listWidth), x, y + 1 + row,
        active ? dark : white, active ? accent : dark);
    }
    if (w === listWidth) return;

    // The main frame already contains the current effect and mirror. Use a separate
    // scratch buffer so browsing cannot overwrite it, even when the input is paused.
    if (source && (source !== this.source || !this.processed)) {
      if (source.width !== this.source?.width || source.height !== this.source?.height) {
        this.pipeline = new CpuShaderPipeline(source.width, source.height);
      }
      this.processed = this.pipeline!.processFrame(source, look.effect, look.mirror);
      this.source = source;
    }
    this.preview.draw(buffer, this.processed ?? frame, { ...look, ramp: getRamp(look.ramp) },
      x + listWidth, y + 1, w - listWidth, rows, time);
  }
}
