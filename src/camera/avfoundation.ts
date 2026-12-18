export const screenHint = "In System Settings → Privacy & Security → Screen & System Audio Recording, allow screen recording for your terminal app, then quit and reopen it.";

// AVFoundation can return frames with protected windows missing instead of
// failing. Check access before launching capture, only for explicit --screen.
export async function requireScreenAccess(request = requestAccess) {
  if (!await request()) throw new Error(`Screen recording permission denied. ${screenHint}`);
}

async function requestAccess() {
  if (process.platform !== "darwin") throw new Error("--screen requires macOS and FFmpeg with AVFoundation.");
  const { dlopen, FFIType } = await import("bun:ffi");
  const graphics = dlopen("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics", {
    CGRequestScreenCaptureAccess: { args: [], returns: FFIType.bool },
  });
  try {
    return graphics.symbols.CGRequestScreenCaptureAccess();
  } finally {
    graphics.close();
  }
}

export function listDevices(binary = Bun.env.FFMPEG_PATH || "ffmpeg") {
  // A successful AVFoundation listing also exits nonzero and writes to stderr.
  try {
    const list = Bun.spawnSync([binary, "-nostdin", "-f", "avfoundation", "-list_devices", "true", "-i", ""],
      { stdin: "ignore", timeout: 5000 });
    const listing = list.stderr.toString();
    if (list.signalCode || !listing.includes("AVFoundation video devices:")) {
      throw new Error(listing.trim().slice(-2048) || "No AVFoundation device list returned");
    }
    return listing;
  } catch (error) {
    throw new Error(`Cannot list cameras. Check FFmpeg with --doctor or set FFMPEG_PATH. ${error}`);
  }
}

export function videoDevices(listing: string) {
  const video = listing.split("AVFoundation video devices:")[1]?.split("AVFoundation audio devices:")[0];
  return Array.from(video?.matchAll(/\[(\d+)\]\s+([^\r\n]+)/g) ?? [],
    match => ({ index: Number(match[1]), name: match[2]!.trim() }));
}

// Numeric AVFoundation inputs include screens after the cameras. Resolve
// explicit camera indices by name so unplugging a camera cannot select a screen.
export function cameraName(index: string, listing: string) {
  const devices = videoDevices(listing);
  const name = devices.find(device => device.index === Number(index))?.name;
  if (!name) throw new Error(`Camera ${index} unavailable. Check FFmpeg's AVFoundation device list.\n${listing.slice(-2048)}`);
  if (/^Capture screen/i.test(name)) throw new Error(`Device ${index} is a display. Use --screen for screen capture.`);
  if (/^[+\-]?\d|:|^none|^default/.test(name) || devices.filter(m => m.name.startsWith(name)).length !== 1) {
    throw new Error(`Cannot uniquely select camera ${index} by name. Omit --camera to use the default camera.`);
  }
  return name;
}
