import { closeSync, constants, fstatSync, openSync, readSync, writeFileSync } from "node:fs";
import { controls, defaults } from "./ascii/adjustments.ts";
import { palettes } from "./ascii/palette.ts";
import { PRESETS, type Preset } from "./ascii/presets.ts";
import { getRampNames, type RampName } from "./ascii/ramps.ts";
import type { Adjustments } from "./ascii/render.ts";
import { getEffectNames, type EffectName } from "./pipeline/effects.ts";

export interface Look {
  preset: Preset;
  effect: EffectName;
  ramp: RampName;
  palette: readonly number[];
  mirror: boolean;
  supersample: boolean;
  color: boolean;
  adjustments: Adjustments;
}

function check(ok: unknown, field: string): asserts ok {
  if (!ok) throw new Error(`Invalid preset ${field}`);
}

function fields(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k)), "fields");
}

function checkName(name: unknown): asserts name is string {
  check(typeof name === "string" && /^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,59}$/.test(name) && name === name.trim(),
    "name (use 1–60 letters, digits, spaces, - or _)");
}

function validate(data: unknown): Look & { name: string } {
  fields(data, ["version", "name", "preset", "effect", "ramp", "palette", "mirror", "supersample", "color", "adjustments"]);
  const { version, name, preset, effect, ramp, palette, mirror, supersample, color, adjustments } = data;
  check(version === 1, "version");
  checkName(name);
  check(preset === "classic" || PRESETS.some(p => p === preset), "style");
  check(getEffectNames().some(e => e === effect), "effect");
  check(getRampNames().some(r => r === ramp), "ramp");
  check(typeof mirror === "boolean" && typeof supersample === "boolean" && typeof color === "boolean", "switches");
  check(Array.isArray(palette) && palette.length === palettes[preset as Preset].length &&
    palette.every(c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)), "palette");
  fields(adjustments, controls.map(c => c.key));
  const values = { ...defaults };
  for (const { key, min, max, step } of controls) {
    const value = adjustments[key];
    check(typeof value === "number" && value >= min && value <= max && Number.isInteger((value - min) / step), key);
    values[key] = value;
  }
  return { name, preset: preset as Preset, effect: effect as EffectName, ramp: ramp as RampName,
    palette: palette.map(hex => parseInt(hex.slice(1), 16)), mirror, supersample, color,
    adjustments: values };
}

export function savePreset(name: string, look: Look): string {
  checkName(name);
  const { preset, effect, mirror, color, supersample, ramp, adjustments } = look;
  const data = { version: 1, name, preset, effect, mirror, color, supersample, ramp, adjustments,
    palette: look.palette.map(c => "#" + c.toString(16).padStart(6, "0")) };
  validate(data);
  const path = name + ".tui-cam.json";
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return path;
}

export function loadPreset(path: string) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    check(stat.isFile() && stat.size > 0 && stat.size <= 16384, "file (expected JSON up to 16 KiB)");
    const bytes = Buffer.alloc(stat.size);
    check(readSync(fd, bytes) === bytes.length, "file");
    return validate(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } finally {
    closeSync(fd);
  }
}
