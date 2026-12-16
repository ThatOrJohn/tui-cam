export const PRESETS = [
  "matrix", "thermal", "blueprint", "gameboy", "crt",
  "glitch", "ghost", "hacker", "braille", "comic",
] as const;

export type Preset = "classic" | typeof PRESETS[number];

export const LABELS: Record<Preset, string> = {
  classic: "Classic", matrix: "Matrix", thermal: "Thermal", blueprint: "Blueprint",
  gameboy: "Game Boy", crt: "CRT", glitch: "Glitch", ghost: "Ghost",
  hacker: "Hacker", braille: "Braille HD", comic: "Comic",
};

export const shortcuts = PRESETS.map((preset, index) => ({
  key: String((index + 1) % 10), preset,
}));
