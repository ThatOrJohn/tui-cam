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

// Numeric AVFoundation inputs include screens after the cameras. Resolve
// explicit camera indices by name so unplugging a camera cannot select a screen.
export function cameraName(index: string, listing: string) {
  const video = listing.split("AVFoundation video devices:")[1]?.split("AVFoundation audio devices:")[0];
  const devices = Array.from(video?.matchAll(/\[(\d+)\]\s+([^\r\n]+)/g) ?? []);
  const name = devices.find(match => Number(match[1]) === Number(index))?.[2]?.trim();
  if (!name) throw new Error(`Camera ${index} unavailable. Check FFmpeg's AVFoundation device list.\n${listing.slice(-2048)}`);
  if (/^Capture screen/i.test(name)) throw new Error(`Device ${index} is a display. Use --screen for screen capture.`);
  if (/^[+\-]?\d|:|^none|^default/.test(name) || devices.filter(m => m[2]?.startsWith(name)).length !== 1) {
    throw new Error(`Cannot uniquely select camera ${index} by name. Omit --camera to use the default camera.`);
  }
  return name;
}
