# Capture the terminal preview

Start [tui-cam](../README.md#quick-start) and select a preset before saving. For scripted conversion of a local file, use [`--export`](../README.md#convert-files-without-opening-the-preview).

[Snapshot](#save-a-png-snapshot) · [Text](#export-a-frame-as-text) · [GIF](#save-a-looping-gif) · [MP4](#record-an-mp4) · [Photo booth](#take-a-photo-booth-strip)

## Record an MP4

Select a preset and press **V**. A red **REC** timer appears at the top right, including in fullscreen. Press **V** again to finish and see the filename. **Q** or **Ctrl+C** also finishes the recording before exit. The app saves a timestamped `tui-cam-*.mp4` in the current directory without replacing existing files.

The silent H.264 video includes preset changes and effects. **Space** holds the image while recording continues. The gallery holds the last single-preset frame until you return. The timer, controls and messages stay out of the video.

The first frame sets the video size, up to 1280 × 720. Resizing preserves proportions with black bars as needed. Recording uses the terminal frame rate up to 30 fps. Set `FFMPEG_PATH` to an FFmpeg executable with libx264 if your default installation lacks it.

## Save a looping GIF

Press **G** to save the last five seconds of the preview. If you just started, you get the available footage. The preview keeps running while the GIF encodes. A message shows the timestamped `tui-cam-*.gif` filename in the current directory. Pressing **Q** during a save waits for it to finish.

For timed capture, choose 1–5 whole seconds. The timer starts with the first visible frame. The app saves the GIF, prints its path and exits.

```bash
# Live webcam
./tui-cam --preset matrix --gif 5

# Moving test pattern without a webcam
./tui-cam --mock --pattern sinewave --preset thermal --gif 5
```

You can switch presets mid-clip. Pausing holds the image while time continues. Opening the gallery, resizing the preview or toggling fullscreen starts a fresh history and resets timed capture. Controls and notifications stay out of the GIF.

The app keeps up to five seconds of styled cells in memory, with a 16 MiB limit for the cell data. It samples at most once every 80 ms and uses the actual elapsed time between samples. GIFs fit within 800 × 600 pixels and loop indefinitely.

## Take a photo booth strip

Choose a preset and press **B**. A three-second countdown runs before each of four shots. Switch presets or effects between shots to mix styles. **Space** freezes the camera image while the countdown continues. Press **B** again to cancel. Opening the gallery or help also discards the unfinished strip.

After the fourth shot, the app shows the filename of a single `tui-cam-*.png` in the current directory. The shots run from top to bottom with white borders and gaps. The first shot sets the size of each panel, up to 1280 × 720 pixels. If you resize the terminal, later shots fit the panel with black bars as needed. The countdown and controls stay out of the image.

## Save a PNG snapshot

Press **I** during live preview or after pausing with **Space**. Choose a preset first if the gallery is open. A brief message shows the saved filename or an error. Snapshots use timestamped `tui-cam-*.png` names in the current directory and never overwrite an existing file.

Each preview cell becomes 12 × 24 pixels, preserving the crop and colors without the status bar or messages. An 80 × 24 terminal with the status bar visible produces a 960 × 552 image. PNGs use Menlo for text, so letter shapes can differ from your terminal font. Blocks and Braille dots are drawn directly.

## Export a frame as text

Press **Space** to freeze a frame or export while the preview is live. **T** saves a timestamped `tui-cam-*.txt` file in the current directory without replacing existing files. **Y** copies the same text using macOS `pbcopy`. In the gallery, select a preset first.

Both shortcuts preserve spaces and line breaks and omit controls and colors. Paste into a monospaced editor with wrapping off. Try Classic or Braille for detail. Thermal, Game Boy and CRT use color to distinguish identical half-block glyphs, so plain text shows a grid of `▀`.
