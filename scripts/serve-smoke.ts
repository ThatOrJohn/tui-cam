import assert from "node:assert/strict";
import { loadImage, createCanvas } from "@napi-rs/canvas";

const origin = "http://127.0.0.1:8765";
let output = "";
const child = Bun.spawn(["./tui-cam", "--mock", "--serve", "--preset", "thermal"], {
  terminal: {
    cols: 100, rows: 30,
    data(_, bytes) { output = (output + Buffer.from(bytes).toString()).replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").slice(-65536); },
  },
});
const terminal = child.terminal!;
let socket: WebSocket | undefined;
const camera = Bun.argv.includes("--camera");
let probe: Bun.Subprocess | undefined;
const timeout = setTimeout(() => {
  console.error("Browser source timed out", output.slice(-300));
  probe?.kill();
  child.kill();
  process.exit(1);
}, camera ? 120000 : 15000);

try {
  for (let i = 0; i < 100 && !output.includes("127.0.0.1") && child.exitCode === null; i++) {
    await Bun.sleep(50);
  }
  assert(output.includes("127.0.0.1"), output.slice(-500));
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<canvas width="1280" height="720">/);
  for (const headers of [new Headers({ Origin: "https://example.org" }), new Headers({ Host: "example.org" })]) {
    assert.equal((await fetch(origin + "/stream", { headers })).status, 403);
  }

  const ws = new WebSocket("ws://127.0.0.1:8765/stream", { headers: { Origin: origin } });
  socket = ws;
  ws.binaryType = "arraybuffer";
  function next() {
    return new Promise<Buffer>((resolve, reject) => {
      ws.onmessage = event => resolve(Buffer.from(event.data));
      ws.onerror = () => reject(new Error("Stream failed"));
      if (ws.readyState === WebSocket.OPEN) ws.send("next");
    });
  }
  const live = await next();
  assert(!live.equals(await next()), "Mock video should move");
  if (camera) {
    probe = Bun.spawn(["swift", "scripts/camera-probe.swift"], { stdout: "inherit", stderr: "inherit" });
    assert.equal(await probe.exited, 0, "Native camera probe failed");
  }
  terminal.write(" ");
  await Bun.sleep(300);
  const frozen = await next();
  if (Bun.argv.includes("--vision")) {
    terminal.write("d");
    // A gradient contains no people. Wait for local compilation and the first mask.
    let cutout = await next();
    while (cutout.equals(frozen)) cutout = await next();
    const alpha = createCanvas(1280, 720).getContext("2d");
    alpha.drawImage(await loadImage(cutout), 0, 0);
    assert(alpha.getImageData(0, 0, 1280, 720).data.every(value => value === 0),
      "A scene without people should be transparent");
    terminal.write("d");
    await Bun.sleep(300);
    assert(frozen.equals(await next()), "Disabling background removal did not restore the paused frame");
    console.log("Empty scene transparency and exact restoration passed.");
  }
  output = "";
  terminal.resize(52, 16);
  terminal.write("h");
  await Bun.sleep(500);
  assert(output.includes("Controls"), "Help should be visible in the terminal");
  assert(frozen.equals(await next()), "Resize and help changed the paused output");
  terminal.write("h");
  await Bun.sleep(100);
  terminal.write("4");
  await Bun.sleep(300);
  const gameboy = await next();
  assert(!frozen.equals(gameboy));
  const image = await loadImage(gameboy);
  assert.equal(image.width, 1280);
  assert.equal(image.height, 720);
  const ctx = createCanvas(1280, 720).getContext("2d");
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, 1280, 720).data;
  for (let i = 0; i < pixels.length; i += 4) {
    assert(pixels[i + 1]! > pixels[i]!, "Expected the green Game Boy palette throughout");
  }
  terminal.write("q");
  assert.equal(await child.exited, 0);
  console.log("Live video, resize, help overlay, paused preset change and quit passed.");
} finally {
  clearTimeout(timeout);
  socket?.close();
  if (child.exitCode === null) child.kill();
  terminal.close();
}
