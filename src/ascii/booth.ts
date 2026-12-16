import type { Canvas } from "@napi-rs/canvas";
import { rasterize } from "./png.ts";
import type { StyledFrame } from "./render.ts";
import { saveExport } from "./save.ts";

const interval = 3000;
const shots = 4;
const gap = 16;

export class PhotoBooth {
  private deadline: number;
  private taken = 0;
  private strip?: Canvas;
  private width = 1280;
  private height = 720;

  constructor(start: number) {
    this.deadline = start + interval;
  }

  label(now: number): string {
    return ` ${this.taken + 1}/${shots} in ${Math.ceil((this.deadline - now) / 1000)}s | B cancel `;
  }

  // Draw each shot immediately because the preview reuses its cell arrays.
  update(cells: StyledFrame, now: number, directory = "."): string | undefined {
    if (now < this.deadline || this.taken === shots) return;
    const frame = rasterize(cells, { width: this.width, height: this.height, scale: this.strip ? Infinity : 1 });
    if (!this.strip) {
      const { createCanvas } = require("@napi-rs/canvas") as typeof import("@napi-rs/canvas");
      this.width = frame.width;
      this.height = frame.height;
      this.strip = createCanvas(this.width + 2 * gap, shots * (this.height + gap) + gap);
      const ctx = this.strip.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, this.strip.width, this.strip.height);
    }

    const ctx = this.strip.getContext("2d");
    const top = gap + this.taken * (this.height + gap);
    ctx.fillStyle = "black";
    ctx.fillRect(gap, top, this.width, this.height);
    ctx.drawImage(frame, gap + Math.floor((this.width - frame.width) / 2),
      top + Math.floor((this.height - frame.height) / 2));
    this.taken++;
    if (this.taken === shots) {
      return saveExport("png", this.strip.toBuffer("image/png"), directory);
    }
    // Always allow a full countdown after a slow render.
    this.deadline = now + interval;
  }
}
