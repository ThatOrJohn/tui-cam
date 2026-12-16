import { RGBA, type OptimizedBuffer } from "@opentui/core";
import type { Preset } from "../ascii/presets.ts";
import { hasBackground } from "../ascii/render.ts";

import { defaults, controls } from "../ascii/adjustments.ts";

const dark = RGBA.fromHex("#17172b");
const white = RGBA.fromHex("#eeeeff");
const accent = RGBA.fromHex("#00ff88");

export class Editor {
  visible = false;
  mirror = false;
  readonly values = { ...defaults };
  private selected = 0;

  private rows(preset: Preset) {
    const rows = controls.filter(row => row.key !== "background" || hasBackground(preset));
    this.selected = Math.min(this.selected, rows.length - 1);
    return rows;
  }

  handle(key: string, preset: Preset): boolean {
    if (!this.visible) return false;
    const rows = this.rows(preset);
    const row = rows[this.selected]!;
    switch (key) {
      case "escape":
        this.visible = false;
        break;
      case "up":
      case "down":
        this.selected = (this.selected + (key === "up" ? -1 : 1) + rows.length) % rows.length;
        break;
      case "left":
      case "right":
        const change = key === "left" ? -row.step : row.step;
        this.values[row.key] = Math.max(row.min, Math.min(row.max, this.values[row.key] + change));
        break;
      case "x":
        Object.assign(this.values, defaults);
        break;
      default:
        return false;
    }
    return true;
  }

  draw(buffer: OptimizedBuffer, x: number, y: number, width: number, height: number, preset: Preset) {
    if (!this.visible || width < 1 || height < 1) return;
    const rows = this.rows(preset);
    const w = Math.min(32, width);
    const left = x + width - w;
    const top = y + Math.max(0, Math.floor((height - rows.length - 4) / 2));
    let line = top;
    const write = (text: string, active = false) => {
      if (line >= y + height) return;
      buffer.drawText(text.padEnd(w).slice(0, w), left, line++, active ? dark : white, active ? accent : dark);
    };
    const full = height >= rows.length + 4;
    if (full) write(" LIVE EDIT    K Save    L Load");
    for (const [index, row] of rows.entries()) {
      const active = index === this.selected;
      if (!active && height < rows.length) continue;
      const value = this.values[row.key];
      const label = row.key === "exposure" ? value.toFixed(2) + " EV" : value + "%";
      const ticks = Math.round(10 * (value - row.min) / (row.max - row.min));
      const bar = "=".repeat(ticks).padEnd(10, "-");
      write(`${active ? ">" : " "} ${row.label.padEnd(10)}${label.padStart(8)} ${bar}`, active);
    }
    write(` M Mirror    ${this.mirror ? "On" : "Off"}`);
    write(" ↑↓ Select    ←→ Adjust");
    write(" X Reset      A / Esc Close");
  }
}
