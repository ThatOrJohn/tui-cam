import { parseArgs } from "node:util";
import { PRESETS, type Preset } from "./ascii/presets.ts";
import { getRampNames } from "./ascii/ramps.ts";
import type { RampName } from "./ascii/ramps.ts";

export interface AppConfig {
  input?: string;
  preset: Preset;
  fullscreen: boolean;
  gifSeconds?: number;
  autoExposure: boolean;
  mock: boolean;
  mockPattern: string;
  fps: number;
  cameraFps: number;
  width?: number;
  height?: number;
  effect: string;
  gpu: boolean;
  mirror: boolean;
  color: boolean;
  ramp: RampName;
  cameraIndex: string;
  debug: boolean;
}

export function parseConfig(args = Bun.argv.slice(2)): AppConfig {

  const { values, positionals } = parseArgs({
    args, allowPositionals: true,
    options: {
      gif: { type: "string" }, "camera-fps": { type: "string" }, resolution: { type: "string" },
      preset: { type: "string" }, ramp: { type: "string" }, camera: { type: "string" },
      fps: { type: "string" }, pattern: { type: "string" }, effect: { type: "string" },
      fullscreen: { type: "boolean" }, "no-auto-exposure": { type: "boolean" },
      mock: { type: "boolean" }, gpu: { type: "boolean" }, "no-gpu": { type: "boolean" },
      mirror: { type: "boolean" }, color: { type: "boolean" }, debug: { type: "boolean" },
    },
  });
  const [input] = positionals;
  if (positionals.length > 1 || input === "") throw new Error("Expected one local image or video path");
  if (input && (values.mock || values.camera !== undefined)) {
    throw new Error("Choose a file, --mock or --camera as the input");
  }
  const fps = Number(values.fps ?? 24);
  if (!Number.isFinite(fps) || fps <= 0) throw new Error("Expected a positive --fps value");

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
  const preset = (values.preset ?? "classic") as Preset;
  if (preset !== "classic" && !PRESETS.some(name => name === preset)) {
    throw new Error(`Expected --preset classic, ${PRESETS.join(", ")}`);
  }
  const ramp = (values.ramp || "standard") as RampName;
  if (!getRampNames().includes(ramp)) throw new Error("Unknown character ramp");

  return {
    input, preset, ramp, gifSeconds,
    fullscreen: !!values.fullscreen,
    autoExposure: !values["no-auto-exposure"],
    mock: !!values.mock,
    mockPattern: values.pattern || "gradient",
    cameraFps,
    fps,
    width,
    height,
    effect: values.effect || "none",
    // The experimental WebGPU probe can crash on macOS. Frames use CPU either way.
    gpu: !!values.gpu && !values["no-gpu"],
    mirror: !!values.mirror,
    color: !!values.color,
    cameraIndex: values.camera || "0",
    debug: !!values.debug,
  };
}
