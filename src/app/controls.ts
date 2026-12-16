import { shortcuts, type Preset } from "../ascii/presets.ts";

export type Action =
  | "save-preset"
  | "load-preset"
  | "toggle-background"
  | "toggle-editor"
  | "toggle-fullscreen"
  | "toggle-gallery"
  | `preset-${Preset}`
  | "copy-text"
  | "toggle-booth"
  | "toggle-video"
  | "save-gif"
  | "save-png"
  | "save-text"
  | "toggle-pause"
  | "cycle-effect"
  | "cycle-ramp"
  | "toggle-mirror"
  | "toggle-supersample"
  | "toggle-help"
  | "quit"
  | "cycle-pattern";

export interface KeyBinding {
  key: string;
  action: Action;
  label: string;
}

export const KEY_BINDINGS: KeyBinding[] = [
  { key: "d", action: "toggle-background", label: "Toggle background removal" },
  { key: "a", action: "toggle-editor", label: "Edit (arrows, X reset)" },
  { key: "k", action: "save-preset", label: "Save named preset" },
  { key: "l", action: "load-preset", label: "Load preset file" },
  { key: "f", action: "toggle-fullscreen", label: "Toggle fullscreen" },
  { key: "tab", action: "toggle-gallery", label: "Live preset gallery" },
  { key: "c", action: "preset-classic", label: "Classic view" },
  { key: "v", action: "toggle-video", label: "Start/stop MP4" },
  { key: "g", action: "save-gif", label: "Save last 5s as GIF" },
  { key: "b", action: "toggle-booth", label: "Start/cancel photo booth" },
  { key: "i", action: "save-png", label: "Save PNG snapshot" },
  { key: "t", action: "save-text", label: "Save text file" },
  { key: "y", action: "copy-text", label: "Copy text" },
  { key: "space", action: "toggle-pause", label: "Pause/resume/replay" },
  { key: "e", action: "cycle-effect", label: "Cycle effect" },
  { key: "r", action: "cycle-ramp", label: "Cycle ramp" },
  { key: "m", action: "toggle-mirror", label: "Toggle mirror" },
  { key: "s", action: "toggle-supersample", label: "Toggle supersample" },
  { key: "p", action: "cycle-pattern", label: "Cycle pattern (mock)" },
  { key: "h", action: "toggle-help", label: "Toggle help" },
  { key: "q", action: "quit", label: "Quit" },
];

const keyToAction = new Map<string, Action>();
for (const binding of KEY_BINDINGS) {
  keyToAction.set(binding.key, binding.action);
}

export function getAction(keyName: string): Action | undefined {
  return keyToAction.get(keyName);
}

for (const { key, preset } of shortcuts) {
  keyToAction.set(key, `preset-${preset}`);
}
