# tui-cam

Turn your webcam, screen, photos or videos into live terminal art on macOS. Compare ten presets, fine-tune a look, then save a clip or send it to OBS.

![A sunset over a mountain lake cycles through Thermal, Blueprint, Game Boy, CRT and Comic](screenshots/demo.gif)

[Quick start](#quick-start) · [Inputs](#usage) · [Presets](#presets) · [Capture](#capture-and-export) · [OBS](#obs-browser-source) · [Controls](#controls) · [CLI options](#cli-options) · [Troubleshooting](#troubleshooting)

## Quick start

### Homebrew on macOS

The [formula](Formula/tui-cam.rb) installs the [stable release](https://github.com/ThatOrJohn/tui-cam/releases/latest) and includes the pinned Bun runtime. Homebrew installs FFmpeg as a dependency. Install it from this repository with these commands.

```bash
brew tap ThatOrJohn/tui-cam https://github.com/ThatOrJohn/tui-cam.git
brew install ThatOrJohn/tui-cam/tui-cam
tui-cam --doctor
tui-cam --mock --pattern sinewave --preset thermal
```

For the development build, add `--HEAD` to the install command. Use `tui-cam` in place of `./tui-cam` in the examples below. To follow the examples that use the sample sunset, use a source checkout.

### From source

Install [Bun](https://bun.sh) 1.3 or later and open a Unicode terminal. The moving test pattern works without FFmpeg, a webcam or screen access.

```bash
git clone https://github.com/ThatOrJohn/tui-cam.git
cd tui-cam
bun install --frozen-lockfile
./tui-cam --mock --pattern sinewave --preset thermal
```

Press **Tab** to compare styles, **3** for Blueprint, then **I** to save a PNG in the current directory. **H** shows the shortcuts and **Q** quits.

For a webcam, screen capture or local files, install [FFmpeg](https://ffmpeg.org/) (`brew install ffmpeg` with Homebrew). Live capture uses AVFoundation. MP4 output also needs the libx264 encoder, even with mock input.

## Usage

Choose one input per run. With no input flag or file, tui-cam opens the default camera.

```bash
./tui-cam                                      # Default webcam
./tui-cam --camera 1 --mirror                  # Specific camera
./tui-cam screenshots/sunset.png --preset thermal
./tui-cam "my clip.mov" --preset matrix
./tui-cam --mock --pattern circle --effect edges
```

![Thermal preview of the included sunset with the terminal status bar and shortcuts](screenshots/live.png)

The preview above shows the [sample image](screenshots/sunset.png) in Thermal. Press **3** then **A** to try the [Blueprint editor](#live-editing).

The preview fills the terminal by cropping from the center, assuming cells twice as tall as they are wide. Resize to adjust the framing. **F** hides the status bar. For the full range of styles, use true color and a font with Braille glyphs.

**Space** freezes the preview. Live capture continues in the background. Local videos pause playback, play silently and hold the last frame until you press **Space** to replay. On a still image, **Space** pauses animated effects.

### Screen capture on macOS

Close sensitive windows and hide notifications before starting. Move the terminal to another display if you see the preview repeating inside itself.

```bash
./tui-cam --screen --fps 12 --preset blueprint --fullscreen
```

This captures the first active display without audio. The red **SCREEN 0** label stays visible in fullscreen and the gallery. It disappears from saved output and OBS. **Q** or **Ctrl+C** stops capture. If screen access fails, tui-cam exits without opening the webcam.

On first use, macOS may ask for screen recording access. If denied, open **System Settings → Privacy & Security → Screen & System Audio Recording**, enable screen recording for the app running your terminal, then quit and reopen that app. See [Apple’s permission guide](https://support.apple.com/guide/mac-help/control-access-screen-system-audio-recording-mchld6aa7d23/mac).

## Presets

Press **Tab** to see the same frame in all ten styles. Press a number to apply one, **C** for Classic or **Tab** again to close the gallery.

![The live gallery compares all ten presets on the same sunset, with Thermal selected](screenshots/gallery.png)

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

### Live editing

![Blueprint outlines with the live editor open and exposure selected](screenshots/editor.png)

Press **A** to open the panel. Use **↑/↓** to select a setting and **←/→** to adjust it. **X** resets the sliders. **M** toggles mirror independently. Close with **A** or **Esc** to keep your changes for this session.

- **Exposure** adjusts brightness by quarter stops from −3 to +3 EV after camera auto-exposure and effects. **Contrast** ranges from 0 to 200%.
- **Density** keeps 25–100% of character positions, leaving gaps without changing the crop or capture size.
- **Motion** changes animation speed in Matrix, Glitch and Hacker, and trail decay in Ghost and CRT. At 0%, animation freezes and trails turn off. The source keeps playing.
- **Background** dims the preset's background color where available. Classic already uses black. Thermal, Game Boy and CRT use both cell colors to draw the image.

Changes apply across built-in presets and their gallery previews. You can adjust a paused frame. Captures include the edits and omit the panel.

### Save and share presets

Press **K**, type a name such as `Blue Hour` and press **Enter**. Share the resulting `Blue Hour.tui-cam.json` file. Press **L** to load it by name or JSON path, or use it from the command line.

```bash
./tui-cam --mock --preset-file "Blue Hour.tui-cam.json"
./tui-cam screenshots/sunset.png --preset-file "Blue Hour.tui-cam.json" --export blue-hour.png
```

Each time you press **Tab** to open the gallery, tui-cam scans the current directory for `*.tui-cam.json` files. Browse saved looks with the **arrow keys** and apply one with **Enter**. **Esc** closes the gallery without applying the highlighted look. Number keys always pick the built-in styles.

<details>
<summary>Preset names, file format and overrides</summary>

Names start with a letter or digit and allow up to 60 ASCII letters, digits, spaces, hyphens and underscores. Version 1 files store the base style, effect, built-in ramp name, palette, source color mode, mirror, supersampling and all five editor sliders. You can edit the `#RRGGBB` colors while keeping their order and count. Glitch derives colors from the input and uses an empty palette.

Presets omit frames, input paths, device selection, camera auto-exposure and animation history. Explicit CLI style flags override saved values. Selecting a different base style uses its built-in palette. The loader checks the version, fields, colors and slider steps and accepts files up to 16 KiB.

</details>

## Capture and export

Select a style in the preview, then use a shortcut. Files get timestamped `tui-cam-*` names in the current directory. Captures keep your edits and leave out the controls.

| Key | Result |
| --- | --- |
| **I** | PNG snapshot of the current frame |
| **G** | Looping GIF of up to the last five seconds |
| **V** | Start or finish a silent H.264 MP4 |
| **B** | Start or cancel a four-shot PNG strip with a three-second countdown per shot |
| **T** / **Y** | Save Unicode text or copy it to the macOS clipboard |

To recreate the opening GIF, run this in a 106-column, 31-row terminal. Press **3**, **4**, **5**, then **0** about a second apart, starting one second into the preview.

```bash
./tui-cam screenshots/sunset.png --preset thermal --gif 5
```

`--gif` captures the **next** 1–5 whole seconds and exits. Changing the terminal size, toggling fullscreen or opening the gallery resets the history. See the [capture guide](docs/CAPTURE.md) for recording limits, sizing and timing.

### Convert files without opening the preview

`--export` converts a local file without opening a terminal UI or camera. The extension selects the output format.

```bash
./tui-cam screenshots/sunset.png --preset braille --export sunset.txt
./tui-cam screenshots/sunset.png --preset thermal --size 80x30 --export thermal.png
./tui-cam clip.mp4 --preset blueprint --fps 12 --export clip.gif
./tui-cam clip.mov --preset thermal --export thermal.mp4
```

- **TXT and PNG** use the first frame. Text preserves spaces and Unicode glyphs without terminal colors.
- **GIF and MP4** render the entire video silently at `--fps` (default 24). GIFs loop and support up to 50 fps. MP4 requires FFmpeg with libx264. Still inputs produce a single frame. For a timed preview capture, use `--gif` separately.
- **Sizing** defaults to a grid that fits the source proportions within 96 columns and 48 rows. Set `--size COLSxROWS` for an exact grid with center cropping, up to 160×90. Each cell measures 12×24 pixels in PNG and MP4, or 6×12 in GIF. `--resolution` still controls decoding.
- **Scripts** can use the exit code. Success prints the saved path and exits with 0. Errors go to stderr and exit with 1. The destination directory must exist. Existing files are never replaced.

## OBS Browser Source

```bash
./tui-cam --serve --mock --preset thermal
```

1. In [OBS Studio](https://obsproject.com/), add a **Browser** source. Leave **Local file** unchecked.
2. Enter `http://127.0.0.1:8765/` and set the size to **1280 × 720**.
3. Press **4** in the terminal. The OBS preview should turn green. Restart without `--mock` to switch to your webcam.

The browser gets a separate 128 × 36 cell render, center-cropped to 16:9. The gallery, prompts, recording timer and screen capture label stay in the terminal. The selected look continues streaming while you browse the gallery. There is no audio.

The server starts only with `--serve` and binds to IPv4 loopback. Use the exact URL above. Other local users and programs can view the feed without a password, including when you use `--screen`. **Q** or **Ctrl+C** stops the server. If port 8765 is busy, free it before restarting.

### OBS Virtual Camera in Zoom

In OBS, put the scene on **Program** and click **Start Virtual Camera**. Select **OBS Virtual Camera** in Zoom’s video settings and check the preview before joining. See the [Zoom preview checklist and troubleshooting guide](docs/OBS.md). The [native macOS experiment](docs/NATIVE_CAMERA.md) does not yet expose a camera to Zoom.

## Local background removal

Start with `--remove-background` or press **D** to toggle it during a session. The first use in each session compiles a small helper with the Xcode Command Line Tools on macOS 12 or later. Apple Vision processes frames locally. No model download or network service is needed.

```bash
./tui-cam --serve --remove-background --preset thermal
./tui-cam portrait.jpg --remove-background --preset blueprint --export cutout.png
```

In OBS, put a **Color Source** or image **below** the Browser Source. The lower layer shows through around people. Use **Program** for the virtual camera to send the combined scene to Zoom. The Browser Source and PNGs retain transparency. The terminal, GIFs, photo strips and MP4s show removed areas in black. Text exports use spaces.

Press **Space** to freeze the input, then **D** to compare the cutout with the full frame. The status bar shows **cutout** while removal is on. Switching presets keeps this setting. Toggling removal starts a fresh GIF history.

Vision checks for people in each frame. An empty scene should be transparent, so use a portrait instead of a mock pattern to see a subject. Fine hair, fast movement and partial views can produce uneven edges or missed detections. Check the preview before sharing and keep sensitive material out of view.

## Controls

<details>
<summary>All keyboard shortcuts</summary>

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
| `D` | Toggle local background removal, including while paused |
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

</details>

## CLI options

Run each of these commands on its own. They exit before starting the preview.

| Command | What it does |
| --- | --- |
| `--help`, `-h` | Show inputs, options, examples and shortcuts. |
| `--version`, `-v` | Print the package version. |
| `--list-cameras` | List AVFoundation cameras with their original indices. Use the printed `--camera INDEX` option to select one. Displays and microphones are excluded. |
| `--doctor` | Check the pinned runtime, OpenTUI, canvas, FFmpeg, AVFoundation input and PAM, GIF and H.264 encoding. Exit 1 if a check fails. |

`--doctor` respects `FFMPEG_PATH` and never opens a camera or display. It cannot confirm device permissions or supported camera rates. A failed media check still allows a mock preview.

<details>
<summary>Flags, accepted values and defaults</summary>

| Flag | Description | Default |
| --- | --- | --- |
| `--preset-file <path>` | Load a saved JSON preset for preview or export | off |
| `--preset <name>` | Start in a style from the [presets table](#presets) or Classic | `classic` |
| `--export <path>` | Convert a local file to TXT, PNG, GIF or MP4 and exit | off |
| `--size <COLSxROWS>` | Set the character grid for `--export` | fit within 96×48 |
| `--gif <seconds>` | Save a looping GIF and exit after 1–5 whole seconds of preview | off |
| `--remove-background` | [Keep people and remove the background](#local-background-removal) using Apple Vision | off |
| `--serve` | [OBS Browser Source](#obs-browser-source) on 127.0.0.1:8765 at 1280 × 720 | off |
| `--fullscreen` | Use the whole terminal without the status bar | off |
| `--no-auto-exposure` | Disable webcam brightness correction | correction on |
| `--screen` | Capture the first active macOS display without audio | off |
| `--mock` | Use mock camera with test patterns | off |
| `--pattern <name>` | `gradient`, `checkerboard`, `sinewave`, `noise`, `bars`, `circle` | `gradient` |
| `--fps <n>` | Preview, screen capture or video export rate | `24` |
| `--camera-fps <n>` | AVFoundation capture rate. Choose a rate listed by your camera. | `30` |
| `--resolution <WxH>` | Source size or local file decode bounds, up to 8,294,400 pixels | `640x360` |
| `--effect <name>` | `none`, `edges`, `posterize`, `contrast`, `invert`, `threshold` | `none` |
| `--ramp <name>` | `standard`, `blocks`, `simple`, `detailed`, `dots` | `standard` |
| `--mirror` | Start with mirror mode on | off |
| `--color` | Use source colors in Classic | off |
| `--gpu` | Experimental WebGPU probe. Can crash on macOS. Frames still use the CPU. | off |
| `--no-gpu` | Skip WebGPU initialization even if `--gpu` is supplied | off |
| `--camera <index>` | AVFoundation camera index. Display indices are rejected. | system default |
| `--debug` | Show debug stats in status bar | off |

</details>

## Troubleshooting

- **Camera won’t start.** Check `ffmpeg -version`, camera permissions and whether another app is using the camera. Set `FFMPEG_PATH=/path/to/ffmpeg ./tui-cam` to select a different executable. If AVFoundation rejects the frame rate, choose an advertised rate with `--camera-fps`. Use `--fps` separately for the preview.
- **Slow or garbled preview.** Try `--resolution 320x180 --fps 12` and check that the terminal font displays `▀▄█` and Braille dots.
- **macOS malloc error or SIGTRAP.** Run `bun install` and use `./tui-cam` or `bun run start` for the pinned Bun 1.4.5 runtime. Running `bun src/index.ts` uses your system Bun. Version 1.3.8 has crashed during WebAssembly cleanup even with mock input. Leave the experimental `--gpu` flag off.

## Development

### Pipeline flow

FFmpeg or the mock generator supplies RGBA frames. The CPU pipeline applies webcam exposure correction, optional person segmentation, mirroring and effects. The [cell renderer](src/ascii/render.ts) samples the center crop and assigns glyphs and colors. [OpenTUI](https://opentui.com) draws the terminal view. Captures use the styled cells directly, and OBS gets a separate fixed-size render over a local WebSocket.

See the [roadmap](docs/ROADMAP.md), [performance measurements](docs/BENCHMARKS.md) and [original design notes](docs/ARCHITECTURE.md).

### Tests

```bash
bun run typecheck
bun run test
bun run test:smoke
bun run test:serve  # Mock terminal and browser stream, requires port 8765
```

The [macOS workflow](.github/workflows/ci.yml) runs type checking, the fast suite, the minute-long smoke test and a Homebrew install and export check on pushes and pull requests.

The fast suite uses FFmpeg to test file playback and includes CLI startup failures using a missing executable and simulated FFmpeg errors. The separate smoke test runs an animated mock preview in a pseudo-terminal for 60 seconds, checks for updates every five seconds, then presses Q and verifies terminal restoration and a clean exit. `bun run test:serve` checks the mock stream through the browser socket. These checks run without webcam access.

For the optional macOS checks, run `bun run test:serve --vision` to check empty-scene transparency and exact restoration over the browser socket. Run `bun run test:person portrait.jpg` with a centered head-and-shoulders photo to check moving edges. It shifts the photo through 16 positions and checks soft edges, alignment, stale pixels and restoration of the original PNG at each position.

Use the [Zoom preview checklist](docs/OBS.md) to test the OBS camera extension and meeting app separately.

## License

[MIT](LICENSE)
