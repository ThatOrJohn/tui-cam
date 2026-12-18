# tui-cam roadmap

The first-run goal is met. A clean Mac installed the stable Homebrew formula and saved a five-second clip in under 30 seconds. The [README](../README.md#quick-start) covers available commands.

Milestone numbers group features. The first stable Homebrew release is [v2.0.0](https://github.com/ThatOrJohn/tui-cam/releases/tag/v2.0.0). Checked items are implemented in the repository. Publication and hardware checks are tracked separately.

## Release readiness

### P0 · Installation and diagnostics

- [x] Package the pinned Bun runtime and declare FFmpeg in a [Homebrew formula](../Formula/tui-cam.rb). Verify that the installed launcher works outside a checkout and can export a PNG. The isolated Apple Silicon install saved a 5.00-second, 59-frame mock GIF in 6.15 seconds and restored the terminal.
- [x] Add `--doctor` to check Bun, native dependencies, FFmpeg, AVFoundation and required encoders without opening a device.
- [x] Add `--help`, `--version` and `--list-cameras`. Preserve camera indices and exclude displays and microphones.
- [x] Add [macOS CI](../.github/workflows/ci.yml) for type checking, tests, a one-minute mock preview and Homebrew installation from the revision under test.

### P1 · Release checks and performance

- [x] [Hosted macOS CI](https://github.com/ThatOrJohn/tui-cam/actions/runs/50230187213) installed from the public tap without a checkout. `tui-cam --mock --preset thermal --gif 5` saved in 6.57 seconds. FFprobe decoded 59 frames over 5.00 seconds and the terminal was restored.
- [x] Release v2.0.0 with matching package metadata, a Git tag and a checksummed Homebrew archive. The default install now tracks stable releases.
- [x] Run a physical webcam past the previous 10–28 second crash window. The Logitech BRIO preview ran for 62 seconds with 30 fps requested at capture and 24 fps targeted for display. Verified frame updates, pause and resume, resize from 100×30 to 80×24, gallery, fullscreen and Q. The terminal was restored, FFmpeg exited and macOS reported the camera idle.
- [ ] Visually confirm webcam framing and exposure. Automated checks verified the grid size and luminance variation only.
- [x] Confirm a real macOS screen permission denial exits with code 1 and recovery instructions before starting capture.
- [ ] On a Mac with screen access granted, verify the SCREEN 0 indicator during fullscreen and gallery use, then confirm Q stops capture. Simulated inputs cover these paths in CI.
- [x] [Benchmark all ten presets](BENCHMARKS.md) at three terminal sizes with preview, recording and an active OBS Browser Source client.

### Performance follow-up

- [ ] Profile Braille drawing and PNG encoding separately while serving a Browser Source. Compare terminal and client FPS with Thermal on the same input.

### Small fixes

- [ ] Reject unknown mock pattern names and print the accepted values.
- [ ] Report CPU rendering in the status bar while WebGPU only probes availability.
- [ ] Keep help readable on short and narrow terminals.
- [ ] Time out webcam startup if FFmpeg stays alive without sending a frame. Restore the terminal and explain how to retry.

## v2.1 · Creative capture

- [ ] Crossfade or glitch between presets during recording, with an instant switch still available.
- [ ] Cycle through a playlist of built-in and saved looks at a chosen interval.
- [ ] Export a labeled PNG contact sheet of all ten presets from one frame.
- [ ] Accept custom character ramps and preserve them in shared preset files.
- [ ] Offer opt-in microphone audio for MP4. Keep the default silent and verify sync on long recordings.

## v2.2 · Terminal output

- [ ] Save ANSI art with foreground and background colors and a final style reset.
- [ ] Stream plain text or ANSI to stdout without opening the interactive UI. Keep diagnostics on stderr and exit cleanly when the reader closes.
- [ ] Record and replay timed terminal output in asciinema format.
- [ ] Add a low-bandwidth SSH mode and measure bytes per second and latency against the default.

## v3.0 · Native macOS virtual camera

- [x] Investigate a [native macOS virtual camera without OBS](NATIVE_CAMERA.md). Verified the Swift producer with 720p mock video.
- [ ] Provision and build the host and camera extension. Verify device selection, playback, disconnect and recovery in Zoom with OBS closed. Keep the existing OBS route available.

## Later experiments

- [ ] Explore opt-in on-device face tracking, automatic framing, extra facial detail and gesture-triggered snapshots.
- [ ] Revisit GPU processing if benchmarks identify a bottleneck. Verify real frame processing, reliable startup and CPU fallback.
- [ ] Review the remaining [rendering experiments](ARCHITECTURE.md#rendering-experiments).

## Completed milestones

### v1.0 shipped

- [x] Fix grayscale ramps, preserve proportions on resize and lift dim camera input.
- [x] Add fullscreen, all [ten presets](../README.md#presets), number shortcuts and a live comparison gallery on Tab. The gallery shipped ahead of the original v1.3 plan.
- [x] Separate camera capture rate from terminal FPS. Default to 30 fps capture and 24 fps display.
- [x] Pin Bun 1.4.5 for project scripts and make WebGPU opt-in. The test suite, mock camera and synthetic FFmpeg runs passed. Initial physical webcam testing also passed.

### v1.0 follow-up

- [x] **Make startup failures actionable.** CLI tests cover a missing executable and simulated FFmpeg library and frame rate failures. Errors retain the original diagnostic and suggest `FFMPEG_PATH` or an advertised `--camera-fps` value.
- [x] **Automate the startup regression check.** `bun run test:smoke` checks a minute of mock preview updates in a pseudo-terminal, sends Q and verifies terminal restoration and exit code 0.
- [x] Show five presets in a looping README GIF with [instructions to reproduce it](../README.md#capture-and-export).

### v1.1 · Capture and share

- [x] Extract a reusable grid of glyphs and foreground/background colors from [CellRenderer](../src/ascii/render.ts). Make the terminal and export paths consume the same styled frame. Keep help, status and gallery labels out of exports.
- [x] Press I to save a PNG of the current image, including a paused frame. Verify color, aspect ratio, half-blocks and Braille against the preview.
- [x] Copy plain Unicode art with Y and save text with T, preserving line breaks and spacing.
- [x] Press G to save the preceding five seconds as a looping GIF using bounded in-memory history. Preserve the actual animation timing and handle shorter sessions. Add timed capture from the CLI, for example `tui-cam --preset matrix --gif 5`.
- [x] Start and stop MP4 recording with V and show a red elapsed-time indicator. Finalize the file on stop or normal quit.
- [x] Press B for a three-second countdown before each of four snapshots and save a vertical PNG strip.
- [x] Show the saved path or a useful error for every export format. Avoid overwriting existing files and test export failures without interrupting the preview. Text, PNG, photo booth, GIF and MP4 exports now cover these cases.

### v1.2 · More input sources

- [x] Open still images and local videos through the [camera source interface](../src/camera/types.ts) without requesting webcam access. Space pauses and resumes playback. At the end, hold the final frame until Space replays the video.
- [x] Support [noninteractive conversion](../README.md#convert-files-without-opening-the-preview), for example `tui-cam avatar.png --export avatar.txt` and `tui-cam clip.mp4 --preset blueprint --export clip.gif`. Check output dimensions, duration and exit codes.
- [x] Add [opt-in screen capture](../README.md#screen-capture-on-macos) with `--screen`. Handle denied permissions and clearly identify the active source.

### v1.3 · Edit and reuse presets

- [x] Add an [optional editing panel](../README.md#live-editing) with live exposure, contrast, character density and motion controls. Keep mirror accessible and expose background controls when available.
- [x] [Save named presets](../README.md#save-and-share-presets) with their effects, palettes, ramps and settings. Load, validate and share preset files. Verify that reopening a saved preset reproduces its settings and that invalid files leave the current view usable.
- [x] Integrate saved presets into the existing [Tab gallery](../README.md#presets) without displacing the ten built-in shortcuts.

### v2.0 · OBS and background removal

- [x] Add an opt-in, loopback-only [browser source](../README.md#obs-browser-source) via `tui-cam --serve`. Stream the styled image at a fixed output size without terminal controls. Verify that terminal resizing leaves the OBS output stable and live preset changes appear in OBS.
- [x] Add [local background removal](../README.md#local-background-removal) with transparent Browser Source and PNG output. Checked a moving portrait at 16 positions and composited it over cyan in OBS. Disabling removal restored the original full-frame OBS screenshot byte for byte.
- [x] Document the [OBS Virtual Camera route to Zoom](../README.md#obs-virtual-camera-in-zoom) and local preview checks.
- [x] Verify motion, resizing and live presets in Zoom’s local preview. Tested with mock video on macOS 27.2.1, OBS 33.0.3 and Zoom Workplace 7.0.0. The paused image kept its framing when the terminal shrank from 110 × 32 to 50 × 14 with Help open. Game Boy applied while paused and Matrix animated after resuming.
