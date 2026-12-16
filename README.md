# tui-cam

Render your webcam, screen, local images, videos or test patterns in the terminal using character ramps, colored half-blocks or Braille dots.

Built with [OpenTUI](https://opentui.com) and [Bun](https://bun.sh).

> "Why stream HD when you can stream `█▓▒░`?" — Ancient terminal wisdom

<!-- Screenshot: main webcam view -->

![tui-cam in action](screenshots/live.png)

## Features

- **Live webcam capture** via ffmpeg — your face, now in glorious monochrome blocks
- **Opt-in screen capture** with a visible display label, including in fullscreen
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

MP4 recording, looping GIFs, photo booth strips, PNG snapshots and Unicode text exports are available now. The [roadmap](docs/ROADMAP.md) tracks remaining v1.0 checks, capture and export, new inputs, custom presets and OBS integration.

## Requirements

- [Bun](https://bun.sh) v1.3+ — The JavaScript runtime that's fast enough to make this nonsense work
- [ffmpeg](https://ffmpeg.org/) — For local images and videos, webcam and screen capture, and MP4 recording. Recording requires the libx264 encoder, even with `--mock`.
- **macOS** (currently uses AVFoundation for camera and screen access)
- A terminal that supports Unicode half-block characters (most modern terminals do)
- A webcam only for camera mode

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

### Screen capture on macOS

```bash
bun run start --screen
bun run start --screen --fps 12 --preset blueprint --fullscreen
```

`--screen` captures the first active display (AVFoundation screen 0) without audio. Close sensitive windows and hide notifications first. Move the preview to another display if you see it repeating inside itself. The red **SCREEN 0** label stays visible in fullscreen and the gallery. **Space** freezes the preview while capture continues. Press **Q** or **Ctrl+C** to stop capture.

On first use, macOS may ask for screen recording access. If denied, open **System Settings → Privacy & Security → Screen & System Audio Recording**, enable screen recording for the app running your terminal, then quit and reopen that app. See [Apple’s permission guide](https://support.apple.com/guide/mac-help/control-access-screen-system-audio-recording-mchld6aa7d23/mac). A failed screen capture exits without switching to the webcam.

Use `--fps` for both screen capture and preview. Webcam exposure correction is disabled. The interactive save keys and timed `--gif` work as usual. The source label is a preview overlay. Use `--export` only with local files.

### Still images and local videos

Pass one local file path before or after the options. Quote paths containing spaces. File mode skips webcam access and automatic exposure correction.

```bash
bun run start screenshots/live.png --preset braille
bun run start --color "my photo.jpg"
bun run start clip.mp4 --preset thermal
bun run start clip.mov --preset matrix --gif 5
```

Videos play silently at their original speed, sampled at the terminal frame rate. Press **Space** to pause or resume. At the end, the last frame stays on screen for styling and export. Press **Space** again to replay from the beginning. Still images stay open until you quit, and **Space** freezes animated presets.

FFmpeg determines which formats are available. Only local file paths are accepted. For files, `--resolution` sets the maximum decoded width and height while preserving proportions. The terminal then crops from the center as it does for the webcam. All preview controls and exports, including photo booth strips, work with file input.

### Convert files without opening the preview

Use `--export` with a local file to run without a terminal or webcam. The output extension selects the format.

```bash
bun run start avatar.png --preset braille --export avatar.txt
bun run start "my photo.jpg" --color --size 80x30 --export portrait.png
bun run start clip.mp4 --preset blueprint --fps 12 --export clip.gif
bun run start clip.mov --preset thermal --export thermal.mp4
```

- **TXT and PNG** use the first frame. Text preserves spaces and Unicode glyphs without terminal colors.
- **GIF and MP4** render the entire video silently at `--fps` (default 24). GIFs loop and support up to 50 fps. MP4 requires FFmpeg with libx264. Still inputs produce a single frame. For a timed preview capture, use `--gif` separately.
- **Sizing** defaults to a grid that fits the source proportions within 96 columns and 48 rows. Set `--size COLSxROWS` for an exact grid with center cropping, up to 160×90. Each cell measures 12×24 pixels in PNG and MP4, or 6×12 in GIF. `--resolution` still controls decoding.
- **Scripts** can use the exit code. Success prints the saved path and exits with 0. Errors go to stderr and exit with 1. The destination directory must exist. Existing files are never replaced.

### Mock camera (no webcam needed)

```bash
bun run start:mock
```

### Presets

Try the gallery with a moving test pattern. Press **Tab** to compare all ten styles, then press a number to select one. **C** returns to Classic. **F** toggles the status bar so the image can fill the terminal.

If the current directory contains [saved presets](#save-and-share-presets), **Tab** also shows a list below the ten built-ins. Use the **arrow keys** to browse and **Enter** to apply the highlighted preset. The preview uses its saved effect, mirror, palette, ramp and edits. **Tab** or **Esc** closes the gallery without applying the selection. **1–9** and **0** always select the original built-ins.

The gallery scans regular `*.tui-cam.json` files each time it opens and reports how many it skipped. Reopen it to refresh the list after adding or editing files. Use **L** for a JSON file elsewhere.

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
| `--preset-file <path>` | Load a saved JSON preset for preview or export | off |
| `--preset <name>` | Start in a style from the table above or Classic | `classic` |
| `--export <path>` | Convert a local file to TXT, PNG, GIF or MP4 and exit | off |
| `--size <COLSxROWS>` | Set the character grid for `--export` | fit within 96×48 |
| `--gif <seconds>` | Save a looping GIF and exit after 1–5 whole seconds of preview | off |
| `--fullscreen` | Use the whole terminal without the status bar | off |
| `--no-auto-exposure` | Disable brightness correction for live input | correction on |
| `--screen` | Capture the first active macOS display without audio | off |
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
| `--camera <index>`   | AVFoundation camera index. Display indices are rejected. | system default           |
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
| Arrow keys, `Enter` | Browse and apply saved presets in the gallery |
| `A` | Toggle the live editing panel |
| `K` | Save a named preset |
| `L` | Load a preset by name or JSON path |
| `1–9`, `0` | Select preset |
| `C` | Return to Classic |
| `F` | Toggle fullscreen |
| `V` | Start or stop MP4 recording |
| `G` | Save the last five seconds as a looping GIF |
| `B` | Start or cancel a four-shot photo booth strip |
| `I` | Save a PNG snapshot |
| `T` | Save Unicode art as a text file |
| `Y` | Copy Unicode art to the macOS clipboard |
| `Space` | Pause, resume or replay a finished video |
| `E`     | Cycle effect              |
| `R`     | Cycle character ramp      |
| `M`     | Toggle mirror             |
| `S`     | Toggle supersample        |
| `P`     | Cycle pattern (mock mode) |
| `H`     | Toggle help overlay       |
| `Q`     | Quit                      |

### Live editing

Press **A** to open the panel. Use **↑/↓** to select a setting and **←/→** to adjust it. **X** resets the sliders. **M** toggles mirror independently. Close with **A** or **Esc** to keep your changes for this session.

- **Exposure** adjusts brightness by quarter stops from −3 to +3 EV after camera auto-exposure and effects. **Contrast** ranges from 0 to 200%.
- **Density** keeps 25–100% of character positions, leaving gaps without changing the crop or capture size.
- **Motion** changes animation speed in Matrix, Glitch and Hacker, and trail decay in Ghost and CRT. At 0%, animation freezes and trails turn off. The source keeps playing.
- **Background** dims the preset's background color where available. Classic already uses black. Thermal, Game Boy and CRT use both cell colors to draw the image.

Changes apply across built-in presets and their gallery previews. You can adjust a paused frame. Captures include the edits and omit the panel.

### Save and share presets

1. Choose a style and make your edits. Press **K**, type a name such as `Blue Hour`, then press **Enter**. This creates `Blue Hour.tui-cam.json` in the current directory. Existing files are never overwritten.
2. Press **L** and type `Blue Hour` or paste the path to a `.json` file. Press **Enter** to load or **Esc** to cancel. A failed load leaves your current view intact.
3. Share the JSON file itself. The recipient can open it with **L** or use it directly from the command line.

```bash
bun run start --mock --preset-file "Blue Hour.tui-cam.json"
bun run start photo.jpg --preset-file "Blue Hour.tui-cam.json" --export portrait.png
```

Names start with a letter or digit and allow up to 60 ASCII letters, digits, spaces, hyphens and underscores. Version 1 files store the base style, effect, built-in ramp name, palette, source color mode, mirror, supersampling and all five editor sliders. You can edit the `#RRGGBB` colors while keeping their order and count. Glitch derives colors from the input and uses an empty palette.

Presets omit frames, input paths, device selection, camera auto-exposure and animation history. Explicit CLI style flags override saved values. Selecting a different base style uses its built-in palette. The loader checks the version, fields, colors and slider steps and accepts files up to 16 KiB.

### Record an MP4

Select a preset and press **V**. A red **REC** timer appears at the top right, including in fullscreen. Press **V** again to finish and see the filename. **Q** or **Ctrl+C** also finishes the recording before exit. The app saves a timestamped `tui-cam-*.mp4` in the current directory without replacing existing files.

The silent H.264 video includes preset changes and effects. **Space** holds the image while recording continues. The gallery holds the last single-preset frame until you return. The timer, controls and messages stay out of the video.

The first frame sets the video size, up to 1280 × 720. Resizing preserves proportions with black bars as needed. Recording uses the terminal frame rate up to 30 fps. Set `FFMPEG_PATH` to an FFmpeg executable with libx264 if your default installation lacks it.

### Save a looping GIF

Press **G** to save the last five seconds of the preview. If you just started, you get the available footage. The preview keeps running while the GIF encodes. A message shows the timestamped `tui-cam-*.gif` filename in the current directory. Pressing **Q** during a save waits for it to finish.

For timed capture, choose 1–5 whole seconds. The timer starts with the first visible frame. The app saves the GIF, prints its path and exits.

```bash
# Live webcam
bun run start --preset matrix --gif 5

# Moving test pattern without a webcam
bun run start --mock --pattern sinewave --preset thermal --gif 5
```

You can switch presets mid-clip. Pausing holds the image while time continues. Opening the gallery, resizing the preview or toggling fullscreen starts a fresh history and resets timed capture. Controls and notifications stay out of the GIF.

The app keeps up to five seconds of styled cells in memory, with a 16 MiB limit for the cell data. It samples at most once every 80 ms and uses the actual elapsed time between samples. GIFs fit within 800 × 600 pixels and loop indefinitely.

### Take a photo booth strip

Choose a preset and press **B**. A three-second countdown runs before each of four shots. Switch presets or effects between shots to mix styles. **Space** freezes the camera image while the countdown continues. Press **B** again to cancel. Opening the gallery or help also discards the unfinished strip.

After the fourth shot, the app shows the filename of a single `tui-cam-*.png` in the current directory. The shots run from top to bottom with white borders and gaps. The first shot sets the size of each panel, up to 1280 × 720 pixels. If you resize the terminal, later shots fit the panel with black bars as needed. The countdown and controls stay out of the image.

### Save a PNG snapshot

Press **I** during live preview or after pausing with **Space**. Choose a preset first if the gallery is open. A brief message shows the saved filename or an error. Snapshots use timestamped `tui-cam-*.png` names in the current directory and never overwrite an existing file.

Each preview cell becomes 12 × 24 pixels, preserving the crop and colors without the status bar or messages. An 80 × 24 terminal with the status bar visible produces a 960 × 552 image. PNGs use Menlo for text, so letter shapes can differ from your terminal font. Blocks and Braille dots are drawn directly.

### Export a frame as text

Press **Space** to freeze a frame or export while the preview is live. **T** saves a timestamped `tui-cam-*.txt` file in the current directory without replacing existing files. **Y** copies the same text using macOS `pbcopy`. In the gallery, select a preset first.

Both shortcuts preserve spaces and line breaks and omit controls and colors. Paste into a monospaced editor with wrapping off. Try Classic or Braille for detail. Thermal, Game Boy and CRT use color to distinguish identical half-block glyphs, so plain text shows a grid of `▀`.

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
Webcam or screen (ffmpeg) / Local image or video (ffmpeg) / Mock patterns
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
    ffmpeg-camera.ts      Live webcam or screen via ffmpeg subprocess
    avfoundation.ts       Screen permission and camera selection
    file-source.ts        Still image and timed video playback via ffmpeg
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

The fast suite uses FFmpeg to test file playback and includes CLI startup failures using a missing executable and simulated FFmpeg errors. The separate smoke test runs an animated mock preview in a pseudo-terminal for 60 seconds, checks for updates every five seconds, then presses Q and verifies terminal restoration and a clean exit. Both run without webcam access.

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
