# Check OBS Virtual Camera in Zoom

Set up the [Browser Source](../README.md#obs-browser-source) first. From the project root, start the test feed with `./tui-cam --serve --mock --preset thermal`.

You can check the full path in Zoom Workplace’s local preview without joining a meeting. Start with the mock Thermal feed so the test pattern is easy to identify.

1. In OBS, make sure the Browser Source fills the scene. For a 720p test, set both the base canvas and output resolution to 1280 × 720 under **Settings → Video**.
2. In **Controls**, open the gear beside **Start Virtual Camera**. Choose **Program** and make sure the test scene is on Program. In Studio Mode, transition it from Preview first. To keep the camera on just the browser feed when you switch scenes, choose **Source** and select the Browser Source instead. See the [OBS Virtual Camera guide](https://obsproject.com/kb/virtual-camera-guide).
3. Click **Start Virtual Camera**. Check that the button changes to **Stop Virtual Camera**. You can leave recording and streaming off.
4. Open Zoom Workplace → **Settings → Video & effects → Video**. The preview may activate your current camera. Note its name, then choose **OBS Virtual Camera** under **Camera**. Keep microphone selection separate. See [Zoom’s video test instructions](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061836).
5. Check the **Zoom preview** against the table below. Zoom may mirror your self-view. Turn off **Mirror my video preview** for a direct comparison and restore it afterward if changed.

| Action in tui-cam | Expected result in Zoom |
| --- | --- |
| Run the mock Thermal feed | The moving violet-to-yellow pattern fills the video area. |
| Press **Space**, resize the terminal, then open and close Help with **H** | The paused image keeps its crop and proportions. No help text or status bar appears. |
| Press **4** while paused | The same image turns Game Boy green without reselecting the camera. |
| Press **Space**, then **1** | The image moves again with falling Matrix characters. |

After testing, restore your previous camera in Zoom and close the preview. Click **Stop Virtual Camera** in OBS, then press **Q** in tui-cam. For a real webcam session, omit `--mock` and check the preview again before joining.

## If OBS Virtual Camera is missing on macOS

- **Blank scene in OBS** — Check that tui-cam is running with `--serve` and open `http://127.0.0.1:8765/` locally. Fix the Browser Source before testing Zoom.
- **OBS cannot start the camera** — On macOS 15 or later, check **System Settings → General → Login Items & Extensions → Camera Extensions** for OBS, then restart OBS. See [OBS’s macOS troubleshooting guide](https://obsproject.com/kb/virtual-camera-troubleshooting).
- **OBS reports “Could not find the virtual camera system process” after an update** — Run `systemextensionsctl list | grep -i obs`. If an older version is waiting to uninstall on reboot, save your work and restart the Mac before retrying. An enabled extension alone does not confirm that the camera is available.
- **Zoom shows the OBS logo and a crossed-out camera** — Check the OBS Controls dock. If it says **Start Virtual Camera**, click it. The preview should switch to the scene without reselecting the device.
- **OBS starts but Zoom cannot find the device** — Quit and reopen Zoom after starting the virtual camera. Check Zoom’s camera access in **System Settings → Privacy & Security → Camera**.
