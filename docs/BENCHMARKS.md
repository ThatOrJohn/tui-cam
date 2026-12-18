# Terminal and capture performance

Preview and MP4 recording stayed close to the 24 fps target across all three sizes. The largest slowdown was **Braille with an active Browser Source**. At 80×24 the terminal fell from 23.51 to 17.77 fps and the stream delivered 11.6 fps. At 200×60 the terminal drew 17.74 fps and the stream delivered 12.0 fps.

Profile [Braille rasterization](../src/ascii/png.ts) and [PNG encoding](../src/browser-source.ts) separately first. Compare Braille with Thermal at the same grid size. Matrix also illustrates why measuring the client matters. At 120×40 its terminal drew 23.61 fps while the client received 12.0 fps. These measurements identify where to look next. They do not isolate the cost of drawing, encoding or client acknowledgements.

## Results

FPS and frame intervals are medians across the ten presets in each group. Peak memory is the largest per-process peak in the group. Drops are summed.

| Terminal | Mode | FPS | Median (ms) | p95 (ms) | Peak MiB | Dropped | Stream FPS range |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 80×24 | Preview | 23.49 | 42.16 | 45.38 | 39.0 | 0 | — |
| 80×24 | MP4 | 23.62 | 42.34 | 43.08 | 138.6 | 0 | — |
| 80×24 | Browser Source | 23.59 | 42.44 | 50.16 | 159.0 | 0 | 11.6–24.0 |
| 120×40 | Preview | 23.53 | 41.95 | 45.91 | 56.0 | 0 | — |
| 120×40 | MP4 | 23.80 | 41.77 | 42.98 | 161.2 | 0 | — |
| 120×40 | Browser Source | 23.66 | 42.28 | 44.29 | 151.8 | 0 | 12.0–24.0 |
| 200×60 | Preview | 23.48 | 42.08 | 46.05 | 98.0 | 0 | — |
| 200×60 | MP4 | 23.59 | 42.41 | 43.51 | 184.5 | 0 | — |
| 200×60 | Browser Source | 23.62 | 42.19 | 44.03 | 155.6 | 0 | 11.6–24.0 |

## Reproduce the run

From a source checkout on macOS with FFmpeg and libx264 available, run the following commands. Leave port 8765 free and close any OBS clients pointing to tui-cam.

```sh
bun install --frozen-lockfile
./tui-cam --doctor
bun run benchmark > results.csv
```

The full run takes about six minutes. For a quick comparison, `bun run benchmark 80x24 thermal braille` measures those two presets in all three modes. Set `FFMPEG_PATH` if the default FFmpeg is unavailable.

The [driver](../scripts/benchmark.ts) starts each case in its own pseudo-terminal, feeds it the 640×360 sine wave at a 24 fps target and quits with Q. Each run uses a new process and a temporary directory. MP4 mode starts a real H.264 recording with V and verifies the file was finalized before removing it. OBS mode connects one local WebSocket client to the actual 1280×720 Browser Source and acknowledges each PNG immediately. This measures delivery up to the client. Decoding, compositing in OBS and drawing in a terminal emulator add work beyond this test.

## Reading the results

The [CSV](benchmark-m1.csv) contains ten presets × three terminal sizes × three modes. The machine was an Apple M1 running macOS 27.0.1, Bun 1.4.5 and FFmpeg 4.4. The application code matches v2.0.0. Cases that overlapped live capture checks were rerun with the webcam idle before inclusion. Each case gets at least 500 ms of warmup and a 2.5-second sample. Treat these short runs as a baseline for profiling. Repeat individual cases before drawing conclusions about small differences.

- **FPS** counts fresh mock frames drawn by OpenTUI. The [probe](../scripts/benchmark-probe.ts) timestamps the completed grid before terminal output. Repeated draws of the same input are excluded.
- **Median and p95** measure milliseconds between fresh draws, including the frame pacing delay. A steady 24 fps corresponds to 41.67 ms. These intervals do not measure CPU time.
- **Dropped** counts mock sequence numbers skipped between the first and last displayed frames. The mock timer shares the event loop with rendering. A stall can delay generation itself, so FPS can fall even when no generated frames were dropped.
- **Peak RSS** is the maximum resident memory of the tui-cam process in MiB, including workers and startup. It excludes the FFmpeg subprocess and the benchmark driver.
- **Stream FPS** counts PNGs received by the Browser Source client per second. MP4 mode reports terminal FPS during recording, which can differ from the encoded frame rate.
