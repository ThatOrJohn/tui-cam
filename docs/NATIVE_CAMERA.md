# Native virtual camera on macOS

A macOS companion app can consume the existing `--serve` feed without OBS. The working prototype stops at native video samples. It does **not** register a camera or make tui-cam selectable in Zoom.

## Reproduce the producer test

On macOS with Swift and the project dependencies installed, leave port 8765 free and run from the repo root.

```sh
bun run test:serve --camera
```

The test starts tui-cam with mock video and the Thermal preset. [The Swift probe](../scripts/camera-probe.swift) connects directly to the loopback WebSocket, decodes PNGs into IOSurface-backed BGRA buffers, composites transparency over black and creates Core Media samples using a fixed 24 fps CMIO stream format. It checks sample readiness, increasing host timestamps and a change in decoded pixels. It acknowledges each frame only after processing it. No browser, OBS, physical camera or extension installation is needed.

On Apple silicon running macOS 27.2.1 with Swift 6.4.2, 48 samples at 1280 × 720 arrived at **23.9 fps** from a 24 fps mock source. This measures first-to-last sample throughput over about two seconds. It doesn't measure meeting latency or sustained performance. The existing WebSocket client separately passed pause, resize, Help, preset change and quit checks.

## Recommended implementation

1. Package a small macOS host app and a [Core Media I/O camera extension](https://developer.apple.com/documentation/coremediaio/creating-a-camera-extension-with-core-media-i-o) (macOS 12.3+). Give the device a stable ID and exclude it from automatic input selection to avoid feedback.
2. Keep the WebSocket and PNG decoder in the host app. Start feeding only on explicit user action. The current Origin check isn't proof of the sender's identity. Use a per-session secret or a private pipe before enabling automatic connections. Keep the extension independent of Bun, network access and physical camera permissions.
3. Give the extension one sink stream for the host and one source stream for conferencing clients. Follow [Apple’s sink queue example](https://developer.apple.com/videos/play/wwdc2022/10022/). Restrict producers to the host, bound the queue and discard stale frames. Use a pixel buffer pool. Start with the tested PNG path and profile before adding a raw transport.
4. Publish the newest frame on a 24 Hz host clock with fresh timestamps, including while the TUI is paused. On disconnect or timeout, clear the last image and show an offline slate. Stop the timer when the last viewer leaves.

## What remains to verify

- Provision the host and extension for the same team with System Extension installation on the host and a shared App Group. This Mac had Apple Development identities, but neither local Xcode profile listed those capabilities. Follow [Apple’s activation process](https://developer.apple.com/documentation/systemextensions/installing-system-extensions-and-drivers) from the containing app in Applications. Plan for user approval, deactivation and [distribution signing](https://developer.apple.com/documentation/systemextensions).
- With OBS closed, confirm the device appears in AVFoundation and Zoom. Check orientation with readable text, color, transparency over black, paused preset changes, multiple viewers, producer loss, reconnect and uninstall. Measure sustained frame rate, CPU and latency with a real input before choosing a shipping format.
