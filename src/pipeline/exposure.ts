import type { Frame } from "../camera/types.ts";

// Keep a stable copy for pause and reprocessing. Camera buffers are recycled.
export class Exposure {
  private pixels = new Uint8ClampedArray(0);
  private histogram = new Uint32Array(256);
  private gain = 0;

  apply(frame: Frame, enabled: boolean): Frame {
    const { data } = frame;
    if (this.pixels.length !== data.length) this.pixels = new Uint8ClampedArray(data.length);
    this.pixels.set(data);
    if (enabled) {
      // Lift dim scenes using the 95th percentile, ignoring small light sources.
      const bins = this.histogram;
      bins.fill(0);
      for (let i = 0; i < data.length; i += 16) {
        const luma = (77 * data[i]! + 150 * data[i + 1]! + 29 * data[i + 2]!) >> 8;
        bins[luma]!++;
      }
      let remaining = Math.ceil(data.length / 16) * 0.05;
      let white = 255;
      while (white > 0 && (remaining -= bins[white]!) > 0) white--;
      const target = Math.min(3, Math.max(1, 225 / Math.max(1, white)));
      this.gain = this.gain ? this.gain + (target - this.gain) * 0.12 : target;
      if (this.gain > 1.01) {
        for (let i = 0; i < data.length; i += 4) {
          this.pixels[i] = data[i]! * this.gain;
          this.pixels[i + 1] = data[i + 1]! * this.gain;
          this.pixels[i + 2] = data[i + 2]! * this.gain;
        }
      }
    }
    return { ...frame, data: this.pixels };
  }
}
