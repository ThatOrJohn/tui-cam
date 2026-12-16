import { loadPreset, type Look } from "./preset-file.ts";
import { defaults } from "./ascii/adjustments.ts";
import { palettes } from "./ascii/palette.ts";
import { getEffectNames, type EffectName } from "./pipeline/effects.ts";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import { PRESETS, type Preset } from "./ascii/presets.ts";
import { getRampNames } from "./ascii/ramps.ts";
import type { RampName } from "./ascii/ramps.ts";

export interface AppConfig extends Look {
  input?: string;
  exportPath?: string;
  size?: { cols: number; rows: number };
  serve: boolean;
  removeBackground: boolean;
  fullscreen: boolean;
  gifSeconds?: number;
  autoExposure: boolean;
  screen: boolean;
  mock: boolean;
  mockPattern: string;
  fps: number;
  cameraFps: number;
  width?: number;
  height?: number;
  gpu: boolean;
  cameraIndex: string;
  debug: boolean;
}

export function parseConfig(args = Bun.argv.slice(2)): AppConfig {

  const { values, positionals } = parseArgs({
    args, allowPositionals: true,
    options: {
      export: { type: "string" }, size: { type: "string" },
      gif: { type: "string" }, "camera-fps": { type: "string" }, resolution: { type: "string" },
      "preset-file": { type: "string" }, preset: { type: "string" }, ramp: { type: "string" }, camera: { type: "string" },
      fps: { type: "string" }, pattern: { type: "string" }, effect: { type: "string" },
      "remove-background": { type: "boolean" },
      serve: { type: "boolean" },
      fullscreen: { type: "boolean" }, "no-auto-exposure": { type: "boolean" },
      screen: { type: "boolean" }, mock: { type: "boolean" }, gpu: { type: "boolean" }, "no-gpu": { type: "boolean" },
      mirror: { type: "boolean" }, color: { type: "boolean" }, debug: { type: "boolean" },
    },
  });
  const [input] = positionals;
  if (positionals.length > 1 || input === "") throw new Error("Expected one local image or video path");
  if ([input, values.screen, values.mock, values.camera !== undefined].filter(Boolean).length > 1) {
    throw new Error("Choose one input: a file, --screen, --mock or --camera");
  }
  if (values.camera !== undefined && !/^\d+$/.test(values.camera)) {
    throw new Error("Expected --camera followed by a numeric camera index. Use --screen for screen capture.");
  }
  if (values.screen && values["camera-fps"] !== undefined) {
    throw new Error("Use --fps for screen capture instead of --camera-fps");
  }
  const fps = Number(values.fps ?? 24);
  if (!Number.isFinite(fps) || fps <= 0) throw new Error("Expected a positive --fps value");

  const exportPath = values.export;
  if (values.serve && exportPath !== undefined) throw new Error("Choose --serve or --export");
  if (exportPath !== undefined) {
    if (!input) throw new Error("--export requires a local image or video");
    if (values.gif !== undefined) throw new Error("Choose --export or --gif");
    const extension = extname(exportPath).toLowerCase();
    if (![".txt", ".png", ".gif", ".mp4"].includes(extension)) {
      throw new Error("Expected --export PATH ending in .txt, .png, .gif or .mp4");
    }
    if (extension === ".gif" && fps > 50) throw new Error("GIF export supports up to 50 fps");
  }
  let size;
  if (values.size !== undefined) {
    if (!exportPath) throw new Error("--size requires --export");
    const [cols, rows] = values.size.split("x").map(Number);
    if (!/^\d+x\d+$/.test(values.size) || !cols || !rows || cols > 160 || rows > 90) {
      throw new Error("Expected --size COLSxROWS (up to 160x90)");
    }
    size = { cols, rows };
  }

  const gifSeconds = values.gif === undefined ? undefined : Number(values.gif);
  if (gifSeconds !== undefined && (!Number.isInteger(gifSeconds) || gifSeconds < 1 || gifSeconds > 5)) {
    throw new Error("Expected --gif followed by 1 to 5 whole seconds");
  }

  const cameraFps = Number(values["camera-fps"] ?? 30);
  if (!Number.isFinite(cameraFps) || cameraFps <= 0) {
    throw new Error("Expected a positive --camera-fps value");
  }

  const resolution = values.resolution;
  const [width, height] = resolution?.split("x").map(Number) ?? [];
  if (resolution !== undefined && (!resolution?.match(/^\d+x\d+$/) || !width || !height || width * height > 8294400)) {
    throw new Error("Expected --resolution WxH (up to 8 megapixels)");
  }
  const saved = values["preset-file"] === undefined ? undefined : loadPreset(values["preset-file"]);
  const effect = (values.effect ?? saved?.effect ?? "none") as EffectName;
  if (!getEffectNames().includes(effect)) throw new Error("Unknown effect");
  const preset = (values.preset ?? saved?.preset ?? "classic") as Preset;
  if (preset !== "classic" && !PRESETS.some(name => name === preset)) {
    throw new Error(`Expected --preset classic, ${PRESETS.join(", ")}`);
  }
  const ramp = (values.ramp ?? saved?.ramp ?? "standard") as RampName;
  if (!getRampNames().includes(ramp)) throw new Error("Unknown character ramp");

  return {
    input, exportPath, size, preset, ramp, gifSeconds,
    removeBackground: !!values["remove-background"],
    serve: !!values.serve,
    fullscreen: !!values.fullscreen,
    screen: !!values.screen,
    autoExposure: !values.screen && !values["no-auto-exposure"],
    mock: !!values.mock,
    mockPattern: values.pattern || "gradient",
    cameraFps,
    fps,
    width,
    height,
    effect,
    palette: saved?.preset === preset ? saved.palette : palettes[preset],
    adjustments: saved?.adjustments ?? { ...defaults },
    supersample: saved?.supersample ?? false,
    // The experimental WebGPU probe can crash on macOS. Frames use CPU either way.
    gpu: !!values.gpu && !values["no-gpu"],
    mirror: values.mirror ?? saved?.mirror ?? false,
    color: values.color ?? saved?.color ?? false,
    cameraIndex: values.camera ?? "default",
    debug: !!values.debug,
  };
}
