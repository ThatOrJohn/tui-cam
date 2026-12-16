import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { rasterize } from "./png.ts";
import type { StyledFrame } from "./render.ts";

declare const self: Worker;
let output: Canvas | undefined;

self.onmessage = ({ data }: MessageEvent<StyledFrame>) => {
  try {
    const frame = rasterize(data, { width: 1280, height: 720, scale: 1 }, "black");
    // H.264 4:2:0 needs even dimensions. Keep the first frame's shape on resize.
    output ??= createCanvas(Math.ceil(frame.width / 2) * 2, Math.ceil(frame.height / 2) * 2);
    const { width, height } = output;
    if (frame.width === width && frame.height === height) {
      const pixels = frame.getContext("2d").getImageData(0, 0, width, height).data.buffer;
      postMessage({ width, height, pixels });
      return;
    }
    const ctx = output.getContext("2d");
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min(width / frame.width, height / frame.height);
    const w = Math.round(frame.width * scale);
    const h = Math.round(frame.height * scale);
    ctx.drawImage(frame, Math.floor((width - w) / 2), Math.floor((height - h) / 2), w, h);
    const pixels = ctx.getImageData(0, 0, width, height).data.buffer;
    postMessage({ width, height, pixels });
  } catch (error) {
    postMessage(String(error));
  }
};
