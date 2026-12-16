import type { StyledFrame } from "./render.ts";

export type GifFrame = { cells: StyledFrame; delay: number };

const windowMs = 5000;
const budget = 16 * 1024 * 1024;

function samePixels(a: StyledFrame, b: StyledFrame) {
  if (a.matte && b.matte && (a.matte.stepX !== b.matte.stepX ||
      !Buffer.from(a.matte.data.buffer).equals(Buffer.from(b.matte.data.buffer)))) return false;
  return Buffer.from(a.glyphs.buffer).equals(Buffer.from(b.glyphs.buffer)) &&
    Buffer.from(a.foreground.buffer).equals(Buffer.from(b.foreground.buffer)) &&
    Buffer.from(a.background.buffer).equals(Buffer.from(b.background.buffer));
}

export class FrameHistory {
  private frames: { at: number; cells: StyledFrame }[] = [];
  private lastSample = -Infinity;
  started?: number;

  clear() {
    this.frames = [];
    this.lastSample = -Infinity;
    this.started = undefined;
  }

  add(cells: StyledFrame, now: number) {
    const { cols, rows, glyphs, foreground, background, matte } = cells;
    const previous = this.frames.at(-1)?.cells;
    if (previous && (previous.cols !== cols || previous.rows !== rows ||
        previous.matte?.data.length !== matte?.data.length)) this.clear();
    this.started ??= now;

    // Reserve the frame spanning the left edge of the window. Sample large
    // terminals less often so the history stays within the same byte budget.
    const capacity = Math.floor(budget / (glyphs.byteLength * 3 + (matte?.data.byteLength ?? 0)));
    if (capacity < 2) return;
    const interval = Math.max(80, windowMs / (capacity - 1));
    if (now - this.lastSample < interval) return;
    this.lastSample = now;
    while (this.frames.length > 1 && this.frames[1]!.at <= now - windowMs) this.frames.shift();
    // Repeated frames (including pause) extend the previous frame's delay.
    if (this.frames.length && previous && samePixels(cells, previous)) return;
    this.frames.push({ at: now, cells: {
      cols, rows, matte, glyphs: glyphs.slice(), foreground: foreground.slice(), background: background.slice(),
    } });
  }

  clip(end: number): GifFrame[] {
    if (!this.frames.length) throw new Error("Shrink the terminal for GIF capture");
    const start = Math.max(this.frames[0]!.at, end - windowMs);
    const result: GifFrame[] = [];
    let elapsed = 0;
    // Round boundaries, not individual delays, so centisecond errors don't accumulate.
    for (const [i, frame] of this.frames.entries()) {
      const until = Math.min(end, this.frames[i + 1]?.at ?? end);
      const boundary = Math.round((until - start) / 10) * 10;
      const delay = boundary - elapsed;
      if (delay >= 20) {
        result.push({ cells: frame.cells, delay });
        elapsed = boundary;
      } else if (until === end && delay > 0 && result.length) {
        result.at(-1)!.delay += delay;
      }
      if (until === end) break;
    }
    return result.length ? result : [{ cells: this.frames[0]!.cells, delay: 20 }];
  }
}
