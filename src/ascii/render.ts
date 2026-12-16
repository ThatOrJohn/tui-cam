import type { OptimizedBuffer } from "@opentui/core";
import type { ProcessedFrame } from "../pipeline/shader-pipeline.ts";
import type { Preset } from "./presets.ts";

const greens = [0x0f380f, 0x306230, 0x8bac0f, 0x9bbc0f];
const heat = [0x08062b, 0x311289, 0x92278f, 0xed3556, 0xff922c, 0xffe55e, 0xfffedd];
const code = "const frame = await camera.read(); if (frame) { render(frame.data); } return pixels.map(x => x * gain); ";
const rain = "01:<>/{}+*XYZ789ABCDEF";
export const brailleBits = [1, 8, 2, 16, 4, 32, 64, 128];
const dither = [0, 4, 2, 6, 3, 7, 1, 5];

function rgb(r: number, g: number, b: number) {
  return (r << 16) | (g << 8) | (b | 0);
}

function tint(color: number, strength: number) {
  return rgb((color >> 16) * strength, ((color >> 8) & 255) * strength, (color & 255) * strength);
}

function thermal(l: number) {
  const t = l * (heat.length - 1);
  const i = Math.min(heat.length - 2, Math.floor(t));
  return tint(heat[i]!, 1 - (t - i)) + tint(heat[i + 1]!, t - i);
}

function paint(array: Float32Array, offset: number, color: number) {
  array[offset] = (color >> 16) / 255;
  array[offset + 1] = ((color >> 8) & 255) / 255;
  array[offset + 2] = (color & 255) / 255;
  array[offset + 3] = 1;
}

// Center crop in square source pixels. A terminal cell is about twice as tall as wide.
export function crop(width: number, height: number, cols: number, rows: number) {
  const step = Math.min(width / cols, height / (rows * 2));
  return { step, left: (width - cols * step) / 2, top: (height - rows * 2 * step) / 2 };
}

export interface Style {
  preset: Preset;
  ramp: string;
  color: boolean;
  supersample: boolean;
}

export class StyledFrame {
  readonly glyphs: Uint32Array;
  readonly foreground: Uint32Array;
  readonly background: Uint32Array;

  constructor(readonly cols: number, readonly rows: number) {
    this.glyphs = new Uint32Array(cols * rows);
    // Packed 0xRRGGBB colors, one pair per cell in row-major order.
    this.foreground = new Uint32Array(cols * rows);
    this.background = new Uint32Array(cols * rows);
  }
}

export function drawCells(buffer: OptimizedBuffer, cells: StyledFrame, left: number, top: number) {
  const { char, fg, bg } = buffer.buffers;
  const { cols, rows, glyphs, foreground, background } = cells;
  for (let y = 0; y < rows; y++) {
    const start = (top + y) * buffer.width + left;
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      char[start + x] = glyphs[i]!;
      paint(fg, (start + x) * 4, foreground[i]!);
      paint(bg, (start + x) * 4, background[i]!);
    }
  }
}

export class CellRenderer {
  private cells = new StyledFrame(0, 0);
  private light = new Float32Array(0);
  private trails = new Float32Array(0);
  private previous = "";
  private lastTime = 0;

  draw(buffer: OptimizedBuffer, frame: ProcessedFrame, style: Style,
       left: number, top: number, cols: number, rows: number, time: number) {
    if (cols < 1 || rows < 1) return;
    const cells = this.render(frame, style, cols, rows, time);
    drawCells(buffer, cells, left, top);
    return cells;
  }

  // The returned grid is reused on the next render. Snapshot before async work.
  render(frame: ProcessedFrame, style: Style, cols: number, rows: number, time: number) {
    if (this.cells.cols !== cols || this.cells.rows !== rows) {
      this.cells = new StyledFrame(cols, rows);
    }
    const { preset, ramp, color, supersample } = style;
    const { luminance, width, height, color: rgba } = frame;
    const area = crop(width, height, cols, rows);
    const pixel = (x: number, y: number) =>
      Math.min(height - 1, Math.floor(area.top + y * area.step * 2)) * width +
      Math.min(width - 1, Math.floor(area.left + x * area.step));
    const key = `${preset}/${cols}/${rows}`;
    if (key !== this.previous) {
      this.light = new Float32Array(cols * rows);
      this.trails = new Float32Array(cols * rows);
      this.previous = key;
    }
    const { light, trails } = this;
    const decay = Math.exp((this.lastTime - time) / (preset === "ghost" ? 520 : 115));
    this.lastTime = time;
    const tick = Math.floor(time / 90);
    const { glyphs, foreground, background } = this.cells;
    const sample = (x: number, y: number, dx: number, dy: number) => {
      if (!supersample) return luminance[pixel(x, y)]!;
      return (luminance[pixel(x - dx, y - dy)]! + luminance[pixel(x + dx, y - dy)]! +
              luminance[pixel(x - dx, y + dy)]! + luminance[pixel(x + dx, y + dy)]!) / 4;
    };
    // Multi-pixel glyphs sample their own subcells directly.
    if (preset !== "braille" && preset !== "thermal" && preset !== "gameboy") {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          light[y * cols + x] = sample(x + .5, y + .5, .25, .25);
        }
      }
    }

    for (let y = 0; y < rows; y++) {
      const band = Math.sin(Math.floor(y / 2) * 37 + tick * 13);
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const l = light[i]!;
        let glyph = ramp.charCodeAt(Math.round(l * (ramp.length - 1)));
        let ink = 0xffffff;
        let paper = 0;
        switch (preset) {
          case "classic":
            if (color && rgba) {
              const p = pixel(x + .5, y + .5) * 4;
              ink = rgb(rgba[p]!, rgba[p + 1]!, rgba[p + 2]!);
            }
            break;
          case "matrix": {
            const period = rows + 12;
            const head = (x * x * 31 + Math.floor(time * (8 + x % 9) / 1000)) % period;
            const distance = (head - y + period) % period;
            const glow = Math.max(0, 1 - distance / 12);
            glyph = rain.charCodeAt((x * 17 + y * 37 + Math.floor((tick + x) / 3)) % rain.length);
            ink = tint(distance === 0 ? 0xcaffdc : 0x27ff76, Math.min(1, l * .82 + glow * (.15 + .45 * l)));
            paper = tint(0x006629, l * l);
            break;
          }
          case "thermal":
          case "gameboy": {
            const palette = preset === "thermal" ? thermal : gameBoy;
            glyph = 0x2580;
            ink = palette(sample(x + .5, y + .25, .25, .125));
            paper = palette(sample(x + .5, y + .75, .25, .125));
            break;
          }
          case "blueprint":
          case "comic": {
            const dx = light[x + 1 < cols ? i + 1 : i]! - light[x ? i - 1 : i]!;
            const dy = light[y + 1 < rows ? i + cols : i]! - light[y ? i - cols : i]!;
            const edge = Math.min(1, Math.hypot(dx, dy) * 2.8);
            if (preset === "blueprint") {
              paper = x % 10 && y % 5 ? 0x041530 : 0x0b2846;
              ink = tint(0x80faff, Math.min(1, .18 + edge));
              glyph = edge < .12 ? (l > .2 && (x + y) % 3 === 0 ? 46 : 32) : Math.abs(dx) > Math.abs(dy) * 2 ? 124 :
                Math.abs(dy) > Math.abs(dx) * 2 ? 45 : dx * dy > 0 ? 47 : 92;
            } else {
              paper = l < .28 ? 0x302449 : l < .52 ? 0xea525b : l < .76 ? 0xffc747 : 0xfff1d2;
              ink = 0x170e29;
              glyph = edge > .78 ? 0x2588 : (x + y) % 2 ? 32 : l < .6 ? 0x2022 : 46;
            }
            break;
          }
          case "crt":
          case "ghost": {
            const echo = trails[i]! * decay;
            trails[i] = Math.max(l, echo);
            if (preset === "ghost") {
              glyph = ramp.charCodeAt(Math.round(trails[i]! * (ramp.length - 1)));
              ink = echo > l + .04 ? 0x8e89ff : 0xcafffa;
              paper = tint(0x42278e, Math.max(0, echo - l));
            } else {
              glyph = 0x2580;
              ink = tint(0xffbd51, trails[i]!);
              paper = tint(0xa34c09, trails[i]!);
            }
            break;
          }
          case "glitch": {
            const offset = Math.abs(band) > .88 ? Math.round(band * cols * .08) : 0;
            const at = (dx: number) => light[y * cols + Math.max(0, Math.min(cols - 1, x + offset + dx))]!;
            const split = offset ? 3 : 1;
            ink = rgb(at(-split) * 255, at(0) * 255, at(split) * 255);
            glyph = ramp.charCodeAt(Math.round(Math.max(at(-split), at(0), at(split)) * (ramp.length - 1)));
            paper = tint(ink, .33);
            break;
          }
          case "hacker":
            glyph = code.charCodeAt((x + y * 29 + tick * (1 + y % 2)) % code.length);
            ink = tint(y % 3 ? 0x65e7ff : 0xff87cc, l);
            paper = tint(0x23456a, l * l);
            break;
          case "braille":
            glyph = 0x2800;
            for (let j = 0; j < 8; j++) {
              const dot = sample(x + (j % 2 + .5) / 2, y + ((j >> 1) + .5) / 4, .125, .0625);
              if (dot * 8 > dither[j]! + .5) glyph |= brailleBits[j]!;
            }
            ink = 0xe0eeff;
            paper = 0x080d1a;
            break;
        }
        glyphs[i] = glyph;
        foreground[i] = ink;
        background[i] = paper;
      }
    }
    return this.cells;
  }
}

function gameBoy(l: number) {
  return greens[Math.round(l * 3)]!;
}
