import { runCommand } from "./cli.ts";
import { startBrowserSource } from "./browser-source.ts";
import { VideoRecording } from "./ascii/video.ts";
import { saveGif } from "./ascii/gif.ts";
import { startSegmentation } from "./pipeline/person.ts";
import { Exposure } from "./pipeline/exposure.ts";
import { LABELS } from "./ascii/presets.ts";
import type { Frame } from "./camera/types.ts";
import { parseConfig } from "./config.ts";
import { MockCamera, getNextPattern, type PatternName } from "./camera/mock-camera.ts";
import { FileSource } from "./camera/file-source.ts";
import { requireScreenAccess } from "./camera/avfoundation.ts";
import { FfmpegCamera } from "./camera/ffmpeg-camera.ts";
import { createShaderPipeline, type ProcessedFrame, type ShaderPipeline } from "./pipeline/shader-pipeline.ts";
import { getNextEffect, type EffectName } from "./pipeline/effects.ts";
import { getRamp, getNextRamp } from "./ascii/ramps.ts";
import { exportFile } from "./export.ts";
import type { CameraSource } from "./camera/types.ts";
import type { Action } from "./app/controls.ts";

const config = await (async () => {
  try {
    const exitCode = await runCommand(Bun.argv.slice(2));
    if (exitCode !== undefined) process.exit(exitCode);
    const options = parseConfig();
    if (options.exportPath) {
      await exportFile(options);
      console.log(`Saved ${options.exportPath}`);
      process.exit(0);
    }
    return options;
  } catch (error) {
    console.error(`tui-cam: ${error}`);
    process.exit(1);
  }
})();

const { TuiCamApp } = await import("./app/app.ts");

// State
let removeBackground = config.removeBackground;
let segmentation: ReturnType<typeof startSegmentation> | undefined;
let paused = false;
let replaying = false;

// Camera is created in main() after we know the output dimensions
let camera: CameraSource;

let pendingGif: Promise<string> | undefined;
let closing = false;

let recording: VideoRecording | undefined;

async function toggleVideo() {
  const viewport = app.viewport;
  if (recording) {
    recording.stop();
    viewport.recordingSince = undefined;
    viewport.notify("Finishing MP4...");
    return;
  }
  const first = viewport.snapshot;
  if (!first) {
    viewport.notify(viewport.gallery ? "Select a preset before recording" : "Waiting for a frame");
    return;
  }
  recording = new VideoRecording(first, () => viewport.snapshot, config.fps);
  viewport.recordingSince = recording.started;
  try {
    const path = await recording.done;
    if (!closing) viewport.notify(`Saved ${path}`);
  } catch (error) {
    if (!closing) viewport.notify(`MP4 failed: ${error}`);
  } finally {
    viewport.recordingSince = undefined;
    recording = undefined;
  }
}

async function exportGif() {
  const viewport = app.viewport;
  if (pendingGif || config.gifSeconds) {
    viewport.notify("GIF capture already in progress");
    return;
  }
  if (!viewport.snapshot) {
    viewport.notify(viewport.gallery ? "Select a preset before exporting" : "Waiting for a frame");
    return;
  }
  try {
    viewport.notify("Saving GIF...");
    pendingGif = saveGif(viewport.history.clip(performance.now()));
    const path = await pendingGif;
    if (!closing) viewport.notify(`Saved ${path}`);
  } catch (error) {
    if (!closing) viewport.notify(`GIF export failed: ${error}`);
  } finally {
    pendingGif = undefined;
  }
}

// Action handler
function handleAction(action: Action): void {
  const view = app.viewport;
  switch (action) {
    case "toggle-video":
      void toggleVideo();
      break;
    case "save-gif":
      void exportGif();
      break;
    case "toggle-background":
      removeBackground = !removeBackground;
      view.notify(removeBackground ? "Removing background..." : "Full frame restored");
      break;
    case "toggle-pause":
      if (replaying) break;
      if (camera instanceof FileSource && camera.ended && !camera.still) {
        replaying = true;
        paused = false;
        camera.stop();
        void camera.start().catch(error => cleanup(String(error))).finally(() => replaying = false);
        break;
      }
      paused = !paused;
      if (camera instanceof FileSource) camera.setPaused(paused);
      break;
    case "cycle-effect":
      view.effect = getNextEffect(view.effect);
      break;
    case "cycle-ramp":
      view.rampName = getNextRamp(view.rampName);
      app.setRamp(getRamp(view.rampName));
      break;
    case "toggle-mirror":
      view.mirror = !view.mirror;
      break;
    case "toggle-supersample":
      view.supersample = !view.supersample;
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
let browser: ReturnType<typeof startBrowserSource> | undefined;

async function main() {
  if (config.screen) await requireScreenAccess();
  if (config.serve) browser = startBrowserSource();
  // Initialize app (creates renderer)
  await app.initialize();

  const view = app.viewport;
  view.applyLook(config);
  if (browser) view.notify(`OBS Browser Source: ${browser.url} (1280x720)`);
  app.statusBar.visible = !config.fullscreen;

  // Keep source pixels independent of terminal size for resize and 2x4 Braille.
  let outWidth = config.width ?? 640;
  let outHeight = config.height ?? 360;
  const exposure = new Exposure();
  let input: Frame | undefined;
  let processed: ProcessedFrame | undefined;
  let previousEffect: EffectName | undefined;
  let previousMirror = view.mirror;
  let elapsed = 0;

  if (config.input) {
    camera = new FileSource(config.input, outWidth, outHeight, config.fps);
  } else if (config.mock) {
    camera = new MockCamera(outWidth, outHeight, config.fps, config.mockPattern as PatternName);
  } else if (config.screen) {
    camera = new FfmpegCamera(outWidth, outHeight, config.fps, "screen");
  } else {
    camera = new FfmpegCamera(outWidth, outHeight, config.fps, "camera", config.cameraIndex, config.cameraFps);
  }

  await camera.start();
  if (camera instanceof FileSource) {
    ({ width: outWidth, height: outHeight } = camera.dimensions);
  }
  pipeline = await createShaderPipeline(outWidth, outHeight, config.gpu);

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
    source: config.screen ? "screen" : config.mock ? `mock:${config.mockPattern}` : "cam",
    effect: view.effect as string,
    ramp: view.rampName,
    isGpu: pipeline.isGpu,
    frameTimeMs: 0,
    mirror: view.mirror,
    supersample: view.supersample,
    debugInfo: undefined as string | undefined,
  };

  // Frame callback - called each frame by OpenTUI's render loop
  app.renderer.setFrameCallback(async (deltaTime: number) => {
    // Concurrency guard: skip if previous frame is still processing
    if (processing) return;
    processing = true;

    try {
      if (replaying) return;
      if ((camera instanceof FfmpegCamera || camera instanceof FileSource) && !camera.isRunning()) {
        const error = camera.lastError;
        // Restore the terminal after OpenTUI finishes this render pass.
        setImmediate(() => cleanup(error));
        return;
      }
      const history = app.viewport.history;
      if (config.gifSeconds && history.started !== undefined) {
        // More frames can arrive before deferred cleanup stops the renderer.
        if (pendingGif) return;
        const end = history.started + config.gifSeconds * 1000;
        if (performance.now() >= end) {
          // End exactly on the requested boundary, even on a slow render tick.
          try {
            pendingGif = saveGif(history.clip(end));
            setImmediate(() => cleanup());
          } catch (error) {
            setImmediate(() => cleanup(String(error)));
          }
          return;
        }
      }
      const { effect: currentEffect, mirror, supersample } = view;
      status.fps = currentFps;
      status.frameTimeMs = lastFrameTime;
      status.effect = currentEffect;
      status.mirror = mirror;
      status.supersample = supersample;
      status.ramp = view.rampName;

      status.preset = app.viewport.gallery ? "Gallery" : LABELS[app.viewport.preset];
      status.paused = paused;
      const frameStart = performance.now();
      const frame = paused && input ? null : camera.getFrame();
      const fresh = frame && frame.timestamp !== lastFrameTimestamp;
      if (fresh) {
        if (camera instanceof FileSource) elapsed = frame.timestamp;
        else elapsed += lastFrameTimestamp < 0 ? 0 : Math.min(100, frame.timestamp - lastFrameTimestamp);
        lastFrameTimestamp = frame.timestamp;
        input = exposure.apply(frame, config.autoExposure && camera instanceof FfmpegCamera);
      }
      if (camera instanceof FileSource) {
        if (camera.ended && !camera.still && status.source !== "ended" && !app.statusBar.visible) {
          app.viewport.notify("End of video. Press Space to replay");
        }
        status.source = camera.still ? "image" : camera.ended ? "ended" : "video";
        if (camera.still && !paused) {
          elapsed += deltaTime;
          app.viewport.setTime(elapsed);
        }
      }
      const maskChanged = !!input?.mask !== removeBackground;
      if (input && (fresh || maskChanged)) {
        if (removeBackground) {
          segmentation ??= startSegmentation(input.width, input.height);
          const mask = await segmentation.segment(input);
          if (closing) return;
          input = { ...input, mask: removeBackground ? mask : undefined };
        } else if (input.mask) {
          input = { ...input, mask: undefined };
        }
      }
      if (removeBackground) status.preset += " · cutout";
      const changed = fresh || maskChanged || currentEffect !== previousEffect || previousMirror !== mirror;
      if (input && changed) {
        previousEffect = currentEffect;
        previousMirror = mirror;
        processed = pipeline.processFrame(input, currentEffect, mirror);
        app.updateFrame(processed, elapsed, input);
      }
      // Presets and adjustments can change even when the input is paused.
      if (browser && processed) {
        void browser.publish(processed, view, elapsed).catch(error => cleanup(String(error)));
      }
      if (!input || !changed) {
        app.updateStatus(status);
        return;
      }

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
             status.debugInfo = status.source;
           }
        }
        
        currentFps = frameCount;
        frameCount = 0;
        lastFpsTime = now;
        status.fps = currentFps;
      }

      if (config.mock) status.source = `mock:${(camera as MockCamera).pattern}`;
      app.updateStatus(status);
    } catch (error) {
      setImmediate(() => cleanup(String(error)));
    } finally {
      processing = false;
    }
  });

  // Start the render loop
  app.start();
}

async function cleanup(error?: string) {
  if (closing) return;
  closing = true;
  browser?.stop();
  recording?.stop();
  segmentation?.stop();
  camera?.stop();
  if (pipeline) pipeline.destroy();
  app.renderer?.destroy();
  const saves = [recording?.done, pendingGif].filter((save): save is Promise<string> => !!save);
  for (const result of await Promise.allSettled(saves)) {
    if (result.status === "fulfilled") {
      const path = result.value;
      process.stdout.write(`Saved ${path}\n`);
    } else {
      error ??= String(result.reason);
    }
  }
  if (error) process.stderr.write(`tui-cam: ${error}\n`);
  process.exit(error ? 1 : 0);
}

// Handle signals
process.on("SIGINT", () => cleanup());
process.on("SIGTERM", () => cleanup());

main().catch((err) => {
  cleanup(String(err));
});
