# tui-cam roadmap

The next goal is to let someone turn a live preview into a shareable five-second clip in under 30 seconds. Start with still images so the same rendering work can support GIFs, recordings and OBS.

The milestones below are proposals. Unchecked items, command examples and shortcut ideas describe future work. See the [README](../README.md#usage) for commands that work today.

## v1.0 shipped

- [x] Fix grayscale ramps, preserve proportions on resize and lift dim camera input.
- [x] Add fullscreen, all [ten presets](../README.md#presets), number shortcuts and a live comparison gallery on Tab. The gallery shipped ahead of the original v1.3 plan.
- [x] Separate camera capture rate from terminal FPS. Default to 30 fps capture and 24 fps display.
- [x] Pin Bun 1.4.5 for project scripts and make WebGPU opt-in. The test suite, mock camera and synthetic FFmpeg runs passed. Initial physical webcam testing also passed.

## v1.0 follow-up

- [ ] **Complete the macOS webcam checklist.** The webcam worked in initial manual testing. Run `bun run start` with the reported 30 fps camera for at least a minute, past the previous 10–28 second crash window. Check framing, exposure, pause, resize, gallery, fullscreen and clean exit with Q. Confirm the camera turns off and the terminal is restored.
- [x] **Make startup failures actionable.** CLI tests cover a missing executable and simulated FFmpeg library and frame rate failures. Errors retain the original diagnostic and suggest `FFMPEG_PATH` or an advertised `--camera-fps` value.
- [x] **Automate the startup regression check.** `bun run test:smoke` checks a minute of mock preview updates in a pseudo-terminal, sends Q and verifies terminal restoration and exit code 0.
- [ ] **Simplify installation.** Evaluate a Homebrew formula or standalone executable. Verify on a clean Mac without a checkout, including how users get FFmpeg for live capture.
- [ ] **Refresh the README demo.** Show five distinct presets in a short looping GIF, with the command used to reproduce it.

## v1.1 · Capture and share

- [x] Extract a reusable grid of glyphs and foreground/background colors from [CellRenderer](../src/ascii/render.ts). Make the terminal and export paths consume the same styled frame. Keep help, status and gallery labels out of exports.
- [x] Press I to save a PNG of the current image, including a paused frame. Verify color, aspect ratio, half-blocks and Braille against the preview.
- [x] Copy plain Unicode art with Y and save text with T, preserving line breaks and spacing.
- [x] Press G to save the preceding five seconds as a looping GIF using bounded in-memory history. Preserve the actual animation timing and handle shorter sessions. Add timed capture from the CLI, for example `tui-cam --preset matrix --gif 5`.
- [x] Start and stop MP4 recording with V and show a red elapsed-time indicator. Finalize the file on stop or normal quit.
- [x] Press B for a three-second countdown before each of four snapshots and save a vertical PNG strip.
- [x] Show the saved path or a useful error for every export format. Avoid overwriting existing files and test export failures without interrupting the preview. Text, PNG, photo booth, GIF and MP4 exports now cover these cases.

## v1.2 · More input sources

- [x] Open still images and local videos through the [camera source interface](../src/camera/types.ts) without requesting webcam access. Space pauses and resumes playback. At the end, hold the final frame until Space replays the video.
- [x] Support [noninteractive conversion](../README.md#convert-files-without-opening-the-preview), for example `tui-cam avatar.png --export avatar.txt` and `tui-cam clip.mp4 --preset blueprint --export clip.gif`. Check output dimensions, duration and exit codes.
- [x] Add [opt-in screen capture](../README.md#screen-capture-on-macos) with `--screen`. Handle denied permissions and clearly identify the active source.

- [ ] Verify live macOS screen capture manually. Check denied and granted access, fullscreen identification, and that quitting stops capture. Automated tests use simulated inputs.

## v1.3 · Edit and reuse presets

- [x] Add an [optional editing panel](../README.md#live-editing) with live exposure, contrast, character density and motion controls. Keep mirror accessible and expose background controls when available.
- [x] [Save named presets](../README.md#save-and-share-presets) with their effects, palettes, ramps and settings. Load, validate and share preset files. Verify that reopening a saved preset reproduces its settings and that invalid files leave the current view usable.
- [x] Integrate saved presets into the existing [Tab gallery](../README.md#presets) without displacing the ten built-in shortcuts.

## v2.0 · OBS and background removal

- [x] Add an opt-in, loopback-only [browser source](../README.md#obs-browser-source) via `tui-cam --serve`. Stream the styled image at a fixed output size without terminal controls. Verify that terminal resizing leaves the OBS output stable and live preset changes appear in OBS.
- [x] Add [local background removal](../README.md#local-background-removal) with transparent Browser Source and PNG output. Checked a moving portrait at 16 positions and composited it over cyan in OBS. Disabling removal restored the original full-frame OBS screenshot byte for byte.
- [x] Document the [OBS Virtual Camera route to Zoom](../README.md#obs-virtual-camera-in-zoom) and local preview checks.
- [x] Verify motion, resizing and live presets in Zoom’s local preview. Tested with mock video on macOS 27.2.1, OBS 33.0.3 and Zoom Workplace 7.0.0. The paused image kept its framing when the terminal shrank from 110 × 32 to 50 × 14 with Help open. Game Boy applied while paused and Matrix animated after resuming.

## Later experiments

- [x] Investigate a [native macOS virtual camera without OBS](NATIVE_CAMERA.md). Verified the Swift producer with 720p mock video.
- [ ] Provision and build the macOS host and camera extension, then verify device selection, playback and disconnect behavior in Zoom with OBS closed.
- [ ] Explore opt-in, on-device face tracking, automatic framing, extra facial detail and gesture-triggered snapshots. Ghost already provides motion trails.
- [ ] Revisit GPU processing only if profiling identifies a bottleneck. Verify actual frame processing, reliable startup and CPU fallback before enabling it by default.
- [ ] Evaluate the [original rendering experiments](ARCHITECTURE.md#rendering-experiments), including low-bandwidth SSH output and text-based recording and replay.
