import { GifEncoder } from "@napi-rs/canvas";
import type { GifFrame } from "./history.ts";
import { rasterize } from "./png.ts";

declare const self: Worker;
self.onmessage = ({ data }: MessageEvent<GifFrame[]>) => {
  try {
    const bounds = { width: 800, height: 600, scale: .5 };
    const first = rasterize(data[0]!.cells, bounds, "black");
    const { width, height } = first;
    using encoder = new GifEncoder(width, height, { repeat: 0 });
    for (const [index, { cells, delay }] of data.entries()) {
      const canvas = index === 0 ? first : rasterize(cells, bounds, "black");
      const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      encoder.addFrame(new Uint8Array(pixels.buffer), width, height, { delay });
    }
    postMessage(encoder.finish());
  } catch (error) {
    postMessage(String(error));
  }
};
