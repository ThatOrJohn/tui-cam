# tui-cam

Real-time ASCII webcam viewer for the terminal. Captures video from your webcam (or generates test patterns) and renders it using character ramps, colored half-blocks or Braille dots.

Built with [OpenTUI](https://opentui.com) and [Bun](https://bun.sh).

> "Why stream HD when you can stream `█▓▒░`?" — Ancient terminal wisdom

<!-- Screenshot: main webcam view -->

![tui-cam in action](screenshots/live.png)

## Features

- **Live webcam capture** via ffmpeg — your face, now in glorious monochrome blocks
- **10 live presets** with a side-by-side gallery and fullscreen mode
- **Adaptive exposure** for dim rooms and aspect-preserving center cropping on resize
- **6 image effects**: edges (Sobel), posterize, contrast, invert, threshold, none
- **5 character ramps**: standard, blocks, simple, detailed (70-char), braille dots
- **Supersampled rendering** mode for when regular sampling isn't extra enough
- **Mirror mode** — see yourself the way you see yourself in the mirror (confusing, we know)
- **Built-in mock camera** with animated test patterns for development (or for pretending you have a webcam)
- **CPU rendering** for all effects and presets
- **Interactive controls** with on-screen help overlay
- **Status bar** with FPS, resolution, effect, and pipeline info (so you know it's working hard)

<!-- Screenshot: edge detection or another effect -->

![Effects demo](screenshots/effects.png)

## Roadmap

Next up is saving the current frame as a PNG and the last five seconds as a GIF. The [roadmap](docs/ROADMAP.md) tracks remaining v1.0 checks, capture and export, new inputs, custom presets and OBS integration.

## Requirements

- [Bun](https://bun.sh) v1.3+ — The JavaScript runtime that's fast enough to make this nonsense work
- [ffmpeg](https://ffmpeg.org/) — For live webcam capture (not needed for `--mock` mode)
- **macOS** (currently uses AVFoundation for camera access)
- A terminal that supports Unicode half-block characters (most modern terminals do)
- A webcam (or the willingness to use `--mock` mode and pretend)

## Install

```bash
git clone https://github.com/ThatOrJohn/tui-cam.git
cd tui-cam
bun install
```

## Usage

### Live webcam

```bash
bun run start
```

### Mock camera (no webcam needed)

```bash
bun run start:mock
```

### Presets

Try the gallery with a moving test pattern. Press **Tab** to compare all ten styles, then press a number to select one. **C** returns to Classic. **F** toggles the status bar so the image can fill the terminal.

```bash
bun run start --mock --pattern sinewave --preset thermal --no-gpu
bun run start --preset matrix --fullscreen
```

| Key | Preset | CLI name | Look |
| --- | --- | --- | --- |
| 1 | Matrix | `matrix` | Falling green characters shaped by brightness |
| 2 | Thermal | `thermal` | Violet to yellow false color |
| 3 | Blueprint | `blueprint` | Cyan contours on a navy grid |
| 4 | Game Boy | `gameboy` | Four shades of green |
| 5 | CRT | `crt` | Amber scanlines and phosphor persistence |
| 6 | Glitch | `glitch` | Displaced bands and split RGB channels |
| 7 | Ghost | `ghost` | Fading violet motion trails |
| 8 | Hacker | `hacker` | Scrolling source code |
| 9 | Braille HD | `braille` | Eight independently sampled dots per cell |
| 0 | Comic | `comic` | Ink outlines, halftones and flat color |

Effects and mirroring apply before styling. Classic, Glitch and Ghost use the selected character ramp. Other presets supply their own glyphs. Space freezes both the image and animation while you compare styles.

The renderer assumes cells twice as tall as they are wide. It fills the available space by cropping from the center, so resizing can trim edges. The status bar shows the source resolution. Use a true-color terminal and a font with Braille support for the full gallery.

### CLI options

| Flag                 | Description                                                                      | Default       |
| -------------------- | -------------------------------------------------------------------------------- | ------------- |
| `--preset <name>` | Start in a style from the table above or Classic | `classic` |
| `--fullscreen` | Use the whole terminal without the status bar | off |
| `--no-auto-exposure` | Disable brightness correction for live input | correction on |
| `--mock`             | Use mock camera with test patterns                                               | off           |
| `--pattern <name>`   | Mock pattern: `gradient`, `checkerboard`, `sinewave`, `noise`, `bars`, `circle`  | `gradient`    |
| `--fps <n>`          | Terminal frame rate                                                                | `24`          |
| `--camera-fps <n>` | AVFoundation capture rate. Choose a rate listed by your camera. | `30` |
| `--resolution <WxH>` | Set source resolution before terminal sampling | `640x360` |
| `--effect <name>`    | Starting effect: `none`, `edges`, `posterize`, `contrast`, `invert`, `threshold` | `none`        |
| `--ramp <name>`      | Character ramp: `standard`, `blocks`, `simple`, `detailed`, `dots`               | `standard`    |
| `--mirror`           | Start with mirror mode on                                                        | off           |
| `--color`            | Use source colors in Classic                                          | off           |
| `--gpu` | Experimental WebGPU initialization. Can crash on macOS. | off |
| `--no-gpu` | Skip WebGPU initialization even if `--gpu` is supplied | CPU by default |
| `--camera <index>`   | Camera device index for ffmpeg                                                   | `0`           |
| `--debug`            | Show debug stats in status bar                                                   | off           |

### Examples

```bash
# Webcam with edge detection
bun run start --effect edges

# Mock camera, block characters, mirrored
bun run start --mock --ramp blocks --mirror

# Webcam at 30fps with detailed ramp
bun run start --fps 30 --ramp detailed

# Use a specific camera
bun run start --camera 1
```

## Controls

| Key     | Action                    |
| ------- | ------------------------- |
| `Tab` | Toggle live gallery |
| `1–9`, `0` | Select preset |
| `C` | Return to Classic |
| `F` | Toggle fullscreen |
| `Space` | Pause / Resume            |
| `E`     | Cycle effect              |
| `R`     | Cycle character ramp      |
| `M`     | Toggle mirror             |
| `S`     | Toggle supersample        |
| `P`     | Cycle pattern (mock mode) |
| `H`     | Toggle help overlay       |
| `Q`     | Quit                      |

## Can I use this as my video feed in a meeting app (e.g., Zoom)?

**Maybe!** But you'll need a virtual camera driver to pipe terminal output as a video source.

### The Technical Answer

tui-cam renders to your terminal (stdout), not to a video device. To use it in Zoom/Teams/Meet, you'd need to:

1. **Capture your terminal** as a video source using screen capture tools
2. **Create a virtual camera** that other apps can see
3. **Route the terminal capture** to that virtual camera

### Practical Options

**On macOS:**

- [OBS Studio](https://obsproject.com/) + [obs-mac-virtualcam](https://github.com/johnboiles/obs-mac-virtualcam) plugin
  - Run tui-cam in a terminal window
  - Use OBS to capture that specific window
  - Enable Virtual Camera in OBS
  - Select "OBS Virtual Camera" in Zoom/Teams

### Why This Is Hilarious

Your video call participants will see:

- You, rendered in Unicode blocks
- Delayed by ~100ms from the screen capture pipeline
- Compressed twice (once by the terminal renderer, once by Zoom)
- Probably triggering questions about your bandwidth

Will your coworkers understand? No.
Will they be impressed? Also no.
Should you do it anyway? **Absolutely.**

### Performance Notes

- Running tui-cam at higher FPS (e.g., `--fps 30`) helps with screen capture smoothness
- Use `--effect edges` for that "security camera footage from 1987" aesthetic
- The `--ramp blocks` option gives a nice chunky look that survives video compression better
- Expect your CPU fan to spin up — you're rendering video, capturing it, then re-encoding it

### Alternative: True Virtual Camera (Advanced)

For the truly dedicated, you could modify tui-cam to:

1. Render ASCII to an offscreen image buffer instead of terminal
2. Write raw frames to a virtual video device
3. Use libraries like `pam-diff` or `sharp` to generate image frames

This would skip the "capture terminal output" step but requires writing a virtual camera driver interface. At that point, you're basically building a new project. Which... actually sounds fun. Pull requests welcome! 🎥

## Architecture

### Pipeline Flow

```
Webcam (ffmpeg) / Mock patterns
  ↓
Raw RGBA frames → stable copy and adaptive exposure (live only)
  ↓
Shader Pipeline (GPU via Three.js WebGPU OR CPU fallback)
  ├─ GPU: bun-webgpu → Metal/Vulkan (currently falls back to CPU for frame processing)
  └─ CPU: Pure JavaScript image effects
  ↓
Effect Processing (edges/Sobel, posterize, contrast, invert, threshold, none)
  ↓
Luminance extraction (Float32Array)
  ↓
Center crop → preset-specific sampling, characters and palettes
  ↓
OpenTUI cell buffers → Terminal (ANSI escape sequences)
```

### GPU Pipeline Status

Normal startup skips WebGPU entirely. All presets and effects run on the CPU. The experimental `--gpu` switch probes the adapter in a subprocess and tries to initialize Three.js, but still delegates frame processing to the CPU.

### Code Structure

```
src/
  camera/
    types.ts              Frame + CameraSource interfaces
    mock-camera.ts        Animated test pattern generator
    ffmpeg-camera.ts      Live webcam via ffmpeg subprocess
  pipeline/
    shader-pipeline.ts    GPU pipeline + CPU fallback, factory
    effects.ts            Image effects (CPU implementations)
    exposure.ts           Smoothed brightness correction
  ascii/
    render.ts             Cell sampling, palettes and temporal effects
    presets.ts            Preset names and shortcuts
    ramps.ts              Character ramp presets
    ascii-mapper.ts       Luminance-to-character mapping
  app/
    viewport.ts           Full view and live preset gallery
    status-bar.ts         Status display bar
    controls.ts           Keybindings
    app.ts                OpenTUI app composition
  config.ts               CLI argument parsing
  index.ts                Entry point
```

## Tests

```bash
bun run test
bun run test:smoke
```

The fast suite includes CLI startup failures using a missing executable and simulated FFmpeg errors. The separate smoke test runs an animated mock preview in a pseudo-terminal for 60 seconds, checks for updates every five seconds, then presses Q and verifies terminal restoration and a clean exit. Both run without webcam access.

## Troubleshooting

### macOS malloc error or SIGTRAP

On macOS with Bun 1.3.8 we reproduced a crash during WebAssembly compiler thread cleanup, including with mock video. The project pins Bun 1.4.5 locally. Run `bun install` after pulling the change and launch with `bun run start` or `bun run start:mock`. Running `bun src/index.ts` directly uses your system runtime instead.

The experimental WebGPU probe can separately crash inside Dawn. Leave `--gpu` off for normal use.

### Other Issues

**Terminal looks garbled:** Make sure your terminal supports Unicode half-block characters (`▀▄█`). Most modern terminals (iTerm2, Warp, Terminal.app) work fine.

**Low FPS:** Try:
- Reducing resolution: `--resolution 80x40`
- Using a simpler ramp: `--ramp blocks`
- Disabling effects: ensure effect is `none`

**FFmpeg errors:** Check that `ffmpeg -version` works and that another app is not using the camera. To select a different FFmpeg binary with AVFoundation support, run `FFMPEG_PATH=/path/to/ffmpeg bun run start`.

If FFmpeg reports a missing library, reinstall FFmpeg or select a working binary with `FFMPEG_PATH`. If AVFoundation rejects the capture rate, use a rate from its mode list. For example, if the camera advertises 30 fps, run `bun run start --camera-fps 30`. The separate `--fps` option controls terminal updates.

## Credits

- [OpenTUI](https://github.com/anthropics/opentui) -- Terminal UI framework
- [Bun](https://bun.sh) -- JavaScript runtime
- [Three.js](https://threejs.org/) -- GPU shader pipeline
- [bun-webgpu](https://github.com/xhyrom/bun-webgpu) -- WebGPU bindings for Bun
- [ffmpeg](https://ffmpeg.org/) -- Video capture

## License

MIT
