import type { GifFrame } from "./history.ts";
import { saveExport } from "./save.ts";

export async function saveGif(frames: GifFrame[], directory = "."): Promise<string> {
  const worker = new Worker(new URL("./gif-worker.ts", import.meta.url));
  try {
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      worker.onmessage = ({ data }) => typeof data === "string" ? reject(new Error(data)) : resolve(data);
      worker.onerror = event => reject(new Error(event.message || "GIF encoder failed"));
      worker.postMessage(frames);
    });
    return saveExport("gif", bytes, directory);
  } finally {
    worker.terminate();
  }
}
