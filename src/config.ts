import { PRESETS, type Preset } from "./ascii/presets.ts";
import { getRampNames } from "./ascii/ramps.ts";
import type { RampName } from "./ascii/ramps.ts";

export interface AppConfig {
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

  function getArg(name: string): string | undefined {
    const idx = args.indexOf(`--${name}`);
    if (idx === -1) return undefined;
    return args[idx + 1];
  }

  function hasFlag(name: string): boolean {
    return args.includes(`--${name}`);
  }

  const gifSeconds = hasFlag("gif") ? Number(getArg("gif")) : undefined;
  if (gifSeconds !== undefined && (!Number.isInteger(gifSeconds) || gifSeconds < 1 || gifSeconds > 5)) {
    throw new Error("Expected --gif followed by 1 to 5 whole seconds");
  }

  const cameraFps = hasFlag("camera-fps") ? Number(getArg("camera-fps")) : 30;
  if (!Number.isFinite(cameraFps) || cameraFps <= 0) {
    throw new Error("Expected a positive --camera-fps value");
  }

  const resolution = getArg("resolution");
  const [width, height] = resolution?.split("x").map(Number) ?? [];
  if (hasFlag("resolution") && (!resolution?.match(/^\d+x\d+$/) || !width || !height || width * height > 8294400)) {
    throw new Error("Expected --resolution WxH (up to 8 megapixels)");
  }
  const preset = (hasFlag("preset") ? getArg("preset") : "classic") as Preset;
  if (preset !== "classic" && !PRESETS.some(name => name === preset)) {
    throw new Error(`Expected --preset classic, ${PRESETS.join(", ")}`);
  }
  const ramp = (getArg("ramp") || "standard") as RampName;
  if (!getRampNames().includes(ramp)) throw new Error("Unknown character ramp");

  return {
    preset, ramp, gifSeconds,
    fullscreen: hasFlag("fullscreen"),
    autoExposure: !hasFlag("no-auto-exposure"),
    mock: hasFlag("mock"),
    mockPattern: getArg("pattern") || "gradient",
    cameraFps,
    fps: parseInt(getArg("fps") || "24", 10),
    width,
    height,
    effect: getArg("effect") || "none",
    // The experimental WebGPU probe can crash on macOS. Frames use CPU either way.
    gpu: hasFlag("gpu") && !hasFlag("no-gpu"),
    mirror: hasFlag("mirror"),
    color: hasFlag("color"),
    cameraIndex: getArg("camera") || "0",
    debug: hasFlag("debug"),
  };
}
