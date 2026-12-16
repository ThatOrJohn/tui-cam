import type { ServerWebSocket } from "bun";
import { rasterize } from "./ascii/png.ts";
import { CellRenderer, type Style } from "./ascii/render.ts";
import type { ProcessedFrame } from "./pipeline/shader-pipeline.ts";

const page = `<!doctype html>
<meta charset="utf-8">
<title>tui-cam</title>
<style>
body { margin: 0; background: transparent; overflow: hidden }
canvas { display: block; width: 100vw; height: 100vh; object-fit: contain }
</style>
<canvas width="1280" height="720"></canvas>
<script>
const ctx = document.querySelector("canvas").getContext("2d");
function connect() {
  const socket = new WebSocket("ws://" + location.host + "/stream");
  socket.onmessage = async event => {
    try {
      const frame = await createImageBitmap(event.data);
      if (socket.readyState === WebSocket.OPEN) {
        ctx.globalCompositeOperation = "copy";
        ctx.drawImage(frame, 0, 0);
        socket.send("next");
      }
      frame.close();
    } catch {
      socket.close();
    }
  };
  socket.onclose = () => {
    ctx.clearRect(0, 0, 1280, 720);
    setTimeout(connect, 1000);
  };
}
connect();
</script>`;

export function startBrowserSource(port = 8765) {
  const renderer = new CellRenderer();
  const ready = new Set<ServerWebSocket<undefined>>();
  let encoding = false;
  const server = Bun.serve({
    hostname: "127.0.0.1", port, development: false,
    fetch(request, server) {
      const path = new URL(request.url).pathname;
      const origin = request.headers.get("origin");
      if (request.headers.get("host") !== server.url.host ||
          (origin !== null && origin !== server.url.origin)) {
        return new Response(null, { status: 403 });
      }
      if (request.method === "GET" && path === "/") {
        return new Response(page, { headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Frame-Options": "DENY",
          "Cross-Origin-Resource-Policy": "same-origin",
        } });
      }
      if (path === "/stream" && origin === server.url.origin && server.upgrade(request)) return;
      return new Response(null, { status: 404 });
    },
    websocket: {
      maxPayloadLength: 16,
      open(socket) { ready.add(socket); },
      message(socket, message) {
        if (message === "next") ready.add(socket);
        else socket.close();
      },
      close(socket) { ready.delete(socket); },
    },
  });

  return {
    url: server.url,
    stop: () => server.stop(true),
    async publish(frame: ProcessedFrame, style: Style, time: number) {
      // Share one encode per tick. Slow viewers skip frames until they acknowledge display.
      if (encoding || !ready.size) return;
      encoding = true;
      try {
        const cells = renderer.render(frame, style, 128, 36, time);
        const png = await rasterize(cells, { width: 1280, height: 720, scale: 1 }).encode("png");
        for (const socket of ready) socket.sendBinary(png);
        ready.clear();
      } finally {
        encoding = false;
      }
    },
  };
}
