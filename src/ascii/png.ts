import { brailleBits, type StyledFrame } from "./render.ts";
import { saveExport } from "./save.ts";

const width = 12;
const height = 24;

function css(rgb: number) {
  return "#" + rgb.toString(16).padStart(6, "0");
}

export function rasterize(
  { cols, rows, glyphs, foreground, background, matte }: StyledFrame,
  bounds?: { width: number; height: number; scale: number },
  backdrop: "transparent" | "black" = "transparent",
) {
  // Load native font support only on first export, inside the app's error handler.
  const { createCanvas } = require("@napi-rs/canvas") as typeof import("@napi-rs/canvas");
  const w = cols * width;
  const h = rows * height;
  const scale = bounds ? Math.min(bounds.scale, bounds.width / w, bounds.height / h) : 1;
  const canvas = createCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.font = "19px Menlo, monospace";
  ctx.textAlign = "center";

  for (let i = 0; i < glyphs.length; i++) {
    const x = (i % cols) * width;
    const y = Math.floor(i / cols) * height;
    const glyph = glyphs[i]!;
    ctx.fillStyle = css(background[i]!);
    ctx.fillRect(x, y, width, height);
    if (glyph === 32 || glyph === 0x2800) continue;
    ctx.fillStyle = css(foreground[i]!);
    if (glyph === 0x2580 || glyph === 0x2588) {
      ctx.fillRect(x, y, width, glyph === 0x2580 ? height / 2 : height);
    } else if (glyph >= 0x2801 && glyph <= 0x28ff) {
      ctx.beginPath();
      for (const [j, bit] of brailleBits.entries()) {
        if (!(glyph & bit)) continue;
        const cx = x + (j % 2 + .5) * width / 2;
        const cy = y + (Math.floor(j / 2) + .5) * height / 4;
        ctx.moveTo(cx + 2, cy);
        ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      }
      ctx.fill();
    } else if (glyph >= 0x2591 && glyph <= 0x2593) {
      // Light, medium and dark shade occupy 1, 2 or 3 pixels per 2x2 tile.
      for (let dy = 0; dy < height; dy += 2) {
        for (let dx = 0; dx < width; dx += 2) {
          ctx.fillRect(x + dx, y + dy, glyph === 0x2593 ? 2 : 1, 1);
          if (glyph !== 0x2591) ctx.fillRect(x + dx + 1, y + dy + 1, 1, 1);
        }
      }
    } else {
      ctx.fillText(String.fromCodePoint(glyph), x + width / 2, y + 18, width);
    }
  }
  if (matte) {
    const alpha = createCanvas(matte.width, matte.height);
    const mask = alpha.getContext("2d");
    const image = mask.createImageData(matte.width, matte.height);
    // Flip the mask before resampling so both orientations use identical
    // interpolation at the boundary of the center crop.
    for (let y = 0; y < matte.height; y++) {
      const row = y * matte.width;
      for (let x = 0; x < matte.width; x++) {
        const col = matte.stepX < 0 ? matte.width - 1 - x : x;
        image.data[4 * (row + x) + 3] = matte.data[row + col]!;
      }
    }
    mask.putImageData(image, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    const left = matte.stepX < 0 ? matte.width - matte.left : matte.left;
    ctx.drawImage(alpha, left, matte.top, Math.abs(matte.stepX) * cols, matte.stepY * rows, 0, 0, w, h);
    if (backdrop === "black") {
      ctx.resetTransform();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.restore();
  }
  return canvas;
}

export function savePng(cells: StyledFrame, directory = ".", now = new Date()): string {
  return saveExport("png", rasterize(cells).toBuffer("image/png"), directory, now);
}
