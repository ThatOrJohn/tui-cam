import pkg from "../package.json";
import { PRESETS } from "./ascii/presets.ts";
import { getRampNames } from "./ascii/ramps.ts";
import { cameraName, listDevices, videoDevices } from "./camera/avfoundation.ts";
import { PATTERNS } from "./camera/mock-camera.ts";
import { getEffectNames } from "./pipeline/effects.ts";

const help = `tui-cam ${pkg.version} — live terminal art for macOS
Usage: tui-cam [file | --camera INDEX | --screen | --mock] [options]
       tui-cam FILE --export OUTPUT [options]

Inputs (default: webcam)
  --camera INDEX       Select a webcam from --list-cameras
  --camera-fps N       Hardware capture rate (30)
  --screen             Capture display 0 without audio
  --mock               Animated test pattern, no camera or FFmpeg needed
  --pattern NAME       ${PATTERNS.join(", ")}
  --resolution WxH     Source size or decode bounds (640x360)
  --fps N              Preview or conversion rate (24)

Appearance
  --preset NAME        classic, ${PRESETS.join(", ")}
  --preset-file PATH   Load a saved JSON look
  --effect NAME        ${getEffectNames().join(", ")}
  --ramp NAME          ${getRampNames().join(", ")}
  --color              Use source colors in Classic
  --mirror             Flip horizontally
  --fullscreen         Hide status bar
  --no-auto-exposure   Disable webcam brightness correction
  --remove-background  Local person cutout with Apple Vision

Output
  --gif SECONDS        Capture the next 1–5 seconds and exit
  --export PATH        Convert a file to .txt, .png, .gif or .mp4
  --size COLSxROWS     Export grid, up to 160x90
  --serve              OBS Browser Source at http://127.0.0.1:8765

Diagnostics
  --debug              Show performance details
  --gpu / --no-gpu     Experimental WebGPU probe (off, may crash, CPU rendering)
  --doctor             Check dependencies without opening capture devices
  --list-cameras       List AVFoundation webcam indices and exit
  -h, --help           Show this help
  -v, --version        Print version

Try: tui-cam --mock --preset thermal --gif 5
     tui-cam photo.jpg --preset braille --export art.txt
Keys: Tab gallery, H controls, I PNG, G last 5s, V MP4, Q quit`;

function ffmpeg(flag: string) {
  const binary = Bun.env.FFMPEG_PATH || "ffmpeg";
  const result = Bun.spawnSync([binary, "-hide_banner", flag], { stdin: "ignore", timeout: 5000 });
  if (!result.success) throw new Error(result.stderr.toString().trim().slice(0, 512) || `${flag} failed`);
  return result.stdout.toString();
}

async function doctor() {
  let failed = false;
  function check(ok: boolean, label: string, hint: string) {
    if (!ok) failed = true;
    console.log(ok ? `OK   ${label}` : `FAIL ${label} — ${hint}`);
  }
  const install = "Run bun install --frozen-lockfile or reinstall tui-cam with Homebrew.";
  check(Bun.version === pkg.devDependencies.bun, `Bun ${Bun.version}`, `Expected ${pkg.devDependencies.bun}. Use the tui-cam launcher. ${install}`);
  for (const name of ["@opentui/core", "@napi-rs/canvas"]) {
    try {
      await import(name);
      check(true, name, "");
    } catch (error) {
      check(false, name, `${error}. ${install}`);
    }
  }
  try {
    const version = ffmpeg("-version").split("\n")[0]!;
    check(version.startsWith("ffmpeg version"), version, "Check FFMPEG_PATH.");
    check(/^\s*D\S*\s+avfoundation\b/m.test(ffmpeg("-devices")), "AVFoundation input", "Use macOS FFmpeg with AVFoundation for live capture.");
    const encoders = ffmpeg("-encoders");
    for (const [name, use] of [["pam", "file input"], ["gif", "GIF conversion"], ["libx264", "MP4"]] as const) {
      check(new RegExp(`^\\s*V\\S*\\s+${name}\\b`, "m").test(encoders), `${name} (${use})`, `Install FFmpeg with ${name} support.`);
    }
  } catch (error) {
    check(false, "FFmpeg", `${error}\nInstall or repair FFmpeg or set FFMPEG_PATH. Mock preview works without FFmpeg.`);
  }
  return failed ? 1 : 0;
}

// Informational commands must exit before renderer initialization or capture.
export async function runCommand(args: string[]): Promise<number | undefined> {
  if (args.length !== 1) return;
  switch (args[0]) {
    case "--help": case "-h":
      console.log(help);
      return 0;
    case "--version": case "-v":
      console.log(pkg.version);
      return 0;
    case "--doctor":
      return doctor();
    case "--list-cameras": {
      const listing = listDevices();
      const cameras = videoDevices(listing).filter(device => !/^Capture screen/i.test(device.name));
      if (!cameras.length) console.log("No webcams found. Try tui-cam --mock.");
      for (const { index, name } of cameras) {
        try {
          cameraName(String(index), listing);
          console.log(`--camera ${index}  ${name}`);
        } catch {
          console.log(`[${index}] ${name} (cannot select uniquely, omit --camera for default)`);
        }
      }
      return 0;
    }
  }
}
