import { chmodSync, linkSync, lstatSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { startSegmentation } from "./pipeline/person.ts";
import { rasterize } from "./ascii/png.ts";
import { getRamp } from "./ascii/ramps.ts";
import { CellRenderer } from "./ascii/render.ts";
import { frameText } from "./ascii/text.ts";
import { encoder } from "./ascii/video.ts";
import { openFile } from "./camera/file-source.ts";
import type { AppConfig } from "./config.ts";
import { createShaderPipeline, type ShaderPipeline } from "./pipeline/shader-pipeline.ts";

function fit(width: number, height: number) {
  const step = Math.max(width / 96, height / 96);
  return {
    cols: Math.max(1, Math.round(width / step)),
    rows: Math.max(1, Math.round(height / (2 * step))),
  };
}

export async function exportFile(config: AppConfig) {
  const path = resolve(config.exportPath!);
  if (lstatSync(path, { throwIfNoEntry: false })) throw new Error(`File already exists: ${path}`);
  const extension = extname(path).toLowerCase();
  const snapshot = extension === ".txt" || extension === ".png";
  const renderer = new CellRenderer();
  const style = { ...config, ramp: getRamp(config.ramp) };
  const temp = mkdtempSync(join(dirname(path), ".tui-cam-"));
  const file = join(temp, "output" + extension);
  let segmentation: ReturnType<typeof startSegmentation> | undefined;
  let pipeline: ShaderPipeline | undefined;
  let output: ReturnType<typeof encoder> | undefined;
  let diagnostic: Promise<string> | undefined;
  let size = config.size;
  let decoder: Awaited<ReturnType<typeof openFile>> | undefined;
  let interrupted = false;
  function cancel() {
    interrupted = true;
    decoder?.proc.kill("SIGKILL");
    output?.kill("SIGKILL");
  }
  process.once("SIGINT", cancel);
  process.once("SIGTERM", cancel);
  try {
    decoder = await openFile(config.input!, config.width ?? 640, config.height ?? 360, config.fps, snapshot);
    for await (const frame of decoder.input) {
      if (interrupted) throw new Error("Export interrupted");
      pipeline ??= await createShaderPipeline(frame.width, frame.height, false);
      size ??= fit(frame.width, frame.height);
      if (config.removeBackground) {
        segmentation ??= startSegmentation(frame.width, frame.height);
        frame.mask = await segmentation.segment(frame);
      }
      const processed = pipeline.processFrame(frame, config.effect, config.mirror);
      const cells = renderer.render(processed, style, size.cols, size.rows, frame.timestamp);
      if (snapshot) {
        const data = extension === ".txt" ? frameText(cells) : rasterize(cells).toBuffer("image/png");
        writeFileSync(file, data);
        continue;
      }

      const canvas = rasterize(cells, extension === ".gif" ? { width: 960, height: 1080, scale: .5 } : undefined, "black");
      if (!output) {
        output = encoder(file, config.fps, canvas);
        diagnostic = output.stderr.text();
      }
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      output.stdin.write(new Uint8Array(pixels.data.buffer));
      await output.stdin.flush();
    }
    if (output) {
      await output.stdin.end();
      if (await output.exited !== 0) throw new Error("FFmpeg encoding failed");
    }
    if (interrupted) throw new Error("Export interrupted");
    if (!statSync(file).size) throw new Error("Empty export");
    chmodSync(file, 0o600);
    // Publish only after both processes succeeded, without replacing a racing writer.
    linkSync(file, path);
  } catch (error) {
    if (output && output.exitCode === null && !output.signalCode) output.kill("SIGKILL");
    const detail = (await diagnostic)?.trim();
    if (interrupted) throw new Error("Export interrupted");
    if (detail) throw new Error(`${error}: ${detail}`);
    throw error;
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
    segmentation?.stop();
    pipeline?.destroy();
    rmSync(temp, { recursive: true, force: true });
  }
}
