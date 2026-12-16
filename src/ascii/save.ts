import { writeFileSync } from "node:fs";
import { join } from "node:path";

// The writer must create the destination exclusively (wx or a hard link).
export function createExport(extension: "txt" | "png" | "gif" | "mp4", directory: string,
                             now: Date, write: (path: string) => void): string {
  const stem = "tui-cam-" + now.toISOString().replaceAll(":", "-");
  for (let i = 0; ; i++) {
    const path = join(directory, stem + (i ? `-${i}` : "") + "." + extension);
    try {
      write(path);
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

export function saveExport(extension: "txt" | "png" | "gif", data: string | Uint8Array, directory = ".", now = new Date()): string {
  return createExport(extension, directory, now, path => writeFileSync(path, data, { flag: "wx", mode: 0o600 }));
}
