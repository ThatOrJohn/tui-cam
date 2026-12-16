import { Exposure } from "./pipeline/exposure.ts";
import { LABELS } from "./ascii/presets.ts";
import type { Frame } from "./camera/types.ts";
import { parseConfig } from "./config.ts";
import { MockCamera, getNextPattern, type PatternName } from "./camera/mock-camera.ts";
import { FfmpegCamera } from "./camera/ffmpeg-camera.ts";
import { createShaderPipeline, type ShaderPipeline } from "./pipeline/shader-pipeline.ts";
import { getNextEffect, type EffectName } from "./pipeline/effects.ts";
import { getRamp } from "./ascii/ramps.ts";
import { AsciiMapper } from "./ascii/ascii-mapper.ts";
import { TuiCamApp } from "./app/app.ts";
import type { CameraSource } from "./camera/types.ts";
import type { Action } from "./app/controls.ts";

const config = parseConfig();

// State
let currentEffect: EffectName = config.effect as EffectName;
let mirror = config.mirror;
let paused = false;
let supersample = false;

// Camera is created in main() after we know the output dimensions
let camera: CameraSource;

// Create mapper
const mapper = new AsciiMapper(config.ramp);

// Action handler
function handleAction(action: Action): void {
  switch (action) {
    case "toggle-pause":
      paused = !paused;
      break;
    case "cycle-effect":
      currentEffect = getNextEffect(currentEffect);
      break;
    case "cycle-ramp":
      const nextRamp = mapper.cycleRamp();
      app.setRamp(getRamp(nextRamp));
      break;
    case "toggle-mirror":
      mirror = !mirror;
      break;
    case "toggle-supersample":
      supersample = !supersample;
      app.viewport.supersample = supersample;
      break;
    case "cycle-pattern":
      if (camera instanceof MockCamera) {
        camera.pattern = getNextPattern(camera.pattern);
      }
      break;
    case "quit":
      cleanup();
      break;
  }
}

// Create app
const app = new TuiCamApp({
  targetFps: config.fps,
  onAction: handleAction,
  color: config.color,
});

let pipeline: ShaderPipeline;

async function main() {
  // Initialize app (creates renderer)
  await app.initialize();

  app.viewport.preset = config.preset;
  app.statusBar.visible = !config.fullscreen;

  // Keep source pixels independent of terminal size for resize and 2x4 Braille.
  const outWidth = config.width ?? 640;
  const outHeight = config.height ?? 360;
  const exposure = new Exposure();
  let input: Frame | undefined;
  let previousEffect: EffectName | undefined;
  let previousMirror = mirror;
  let elapsed = 0;

  if (config.mock) {
    camera = new MockCamera(outWidth, outHeight, config.fps, config.mockPattern as PatternName);
  } else {
    camera = new FfmpegCamera(outWidth, outHeight, config.fps, config.cameraIndex, config.cameraFps);
  }

  // Create pipeline — input and output dimensions now match
  pipeline = await createShaderPipeline(outWidth, outHeight, config.gpu);

  // Start camera
  await camera.start();

  // Initialize ramp in viewport
  app.setRamp(getRamp(mapper.getRampName()));

  // FPS tracking
  let frameCount = 0;
  let lastFpsTime = performance.now();
  let currentFps = 0;
  let lastFrameTime = 0;
  let lastFrameTimestamp = -1;
  let processing = false; // Concurrency guard

  // Pre-allocate status object — mutate in place instead of creating new objects each frame
  const status = {
    preset: LABELS[config.preset],
    paused: false,
    fps: 0,
    targetFps: config.fps,
    width: outWidth,
    height: outHeight,
    source: config.mock ? `mock:${config.mockPattern}` : "cam",
    effect: currentEffect as string,
    ramp: mapper.getRampName(),
    isGpu: pipeline.isGpu,
    frameTimeMs: 0,
    mirror,
    supersample,
    debugInfo: undefined as string | undefined,
  };

  // Frame callback - called each frame by OpenTUI's render loop
  app.renderer.setFrameCallback(async (_deltaTime: number) => {
    // Concurrency guard: skip if previous frame is still processing
    if (processing) return;
    processing = true;

    try {
      if (camera instanceof FfmpegCamera && !camera.isRunning()) {
        const error = camera.lastError.trim() || "FFmpeg stopped. Check the camera and FFMPEG_PATH.";
        // Restore the terminal after OpenTUI finishes this render pass.
        setImmediate(() => cleanup(error));
        return;
      }
      // Update volatile status fields
      status.fps = currentFps;
      status.frameTimeMs = lastFrameTime;
      status.effect = currentEffect;
      status.mirror = mirror;
      status.supersample = supersample;
      status.ramp = mapper.getRampName();

      status.preset = app.viewport.gallery ? "Gallery" : LABELS[app.viewport.preset];
      status.paused = paused;
      const frameStart = performance.now();
      const frame = paused && input ? null : camera.getFrame();
      const fresh = frame && frame.timestamp !== lastFrameTimestamp;
      if (fresh) {
        elapsed += lastFrameTimestamp < 0 ? 0 : Math.min(100, frame.timestamp - lastFrameTimestamp);
        lastFrameTimestamp = frame.timestamp;
        input = exposure.apply(frame, config.autoExposure && !config.mock);
      }
      if (!input || (!fresh && currentEffect === previousEffect && previousMirror === mirror)) {
        app.updateStatus(status);
        return;
      }
      previousEffect = currentEffect;
      previousMirror = mirror;
      app.updateFrame(pipeline.processFrame(input, currentEffect, mirror), elapsed);

      // Track FPS
      frameCount++;
      const now = performance.now();
      lastFrameTime = now - frameStart;
      status.frameTimeMs = lastFrameTime;

      // Debug logging every ~1 second
      if (now - lastFpsTime >= 1000) {
        if (config.debug) {
           if (camera instanceof FfmpegCamera) {
             status.debugInfo = camera.getDebugStats();
           } else {
             status.debugInfo = "mock";
           }
        }
        
        currentFps = frameCount;
        frameCount = 0;
        lastFpsTime = now;
        status.fps = currentFps;
      }

      if (config.mock) status.source = `mock:${(camera as MockCamera).pattern}`;
      app.updateStatus(status);
    } finally {
      processing = false;
    }
  });

  // Start the render loop
  app.start();
}

function cleanup(error?: string) {
  camera?.stop();
  if (pipeline) pipeline.destroy();
  app.renderer?.destroy();
  if (error) process.stderr.write(`tui-cam: ${error}\n`);
  process.exit(error ? 1 : 0);
}

// Handle signals
process.on("SIGINT", () => cleanup());
process.on("SIGTERM", () => cleanup());

main().catch((err) => {
  cleanup(String(err));
});
