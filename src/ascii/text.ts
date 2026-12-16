import { saveExport } from "./save.ts";
import { visible, type StyledFrame } from "./render.ts";

export function frameText({ glyphs, cols, rows, matte }: StyledFrame): string {
  const lines: string[] = [];
  for (let y = 0; y < rows; y++) {
    const line = glyphs.subarray(y * cols, (y + 1) * cols);
    lines.push(String.fromCodePoint(...(matte ? line.map((g, x) => visible(matte, x, y) ? g : 32) : line)));
  }
  return lines.join("\n");
}

export function saveText(text: string, directory = ".", now = new Date()): string {
  return saveExport("txt", text, directory, now);
}

export async function copyText(text: string): Promise<void> {
  const child = Bun.spawn(["/usr/bin/pbcopy"], {
    stdin: new TextEncoder().encode(text),
    stdout: "ignore",
    stderr: "pipe",
    env: { ...process.env, LC_ALL: "en_US.UTF-8" },
    timeout: 3000,
  });
  const [code, diagnostic] = await Promise.all([child.exited, child.stderr.text()]);
  if (code !== 0) throw new Error(diagnostic.trim() || "pbcopy failed");
}
