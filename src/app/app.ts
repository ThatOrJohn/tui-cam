import type { Frame } from "../camera/types.ts";
import { loadPreset, savePreset } from "../preset-file.ts";
import { savePng } from "../ascii/png.ts";
import { frameText, saveText, copyText } from "../ascii/text.ts";
import {
  createCliRenderer,
  type CliRenderer,
  BoxRenderable,
  RGBA,
} from "@opentui/core";
import type { Preset } from "../ascii/presets.ts";
import type { KeyEvent } from "@opentui/core";
import { AsciiViewport } from "./viewport.ts";
import { StatusBar, type StatusInfo } from "./status-bar.ts";
import { getAction, KEY_BINDINGS, type Action } from "./controls.ts";
import type { ProcessedFrame } from "../pipeline/shader-pipeline.ts";

export interface TuiCamAppOptions {
  targetFps: number;
  onAction: (action: Action) => void;
  color?: boolean;
}

export class TuiCamApp {
  renderer!: CliRenderer;
  viewport!: AsciiViewport;
  statusBar!: StatusBar;
  private entry?: { save: boolean; text: string };
  private helpVisible = false;
  private helpOverlay: BoxRenderable | null = null;
  private onAction: (action: Action) => void;
  private targetFps: number;
  private color: boolean;

  constructor(options: TuiCamAppOptions) {
    this.onAction = options.onAction;
    this.targetFps = options.targetFps;
    this.color = options.color ?? false;
  }

  async initialize(renderer?: CliRenderer): Promise<void> {
    this.renderer = renderer ?? await createCliRenderer({
      targetFps: this.targetFps,
      exitOnCtrlC: false,
      useMouse: false,
    });

    const ctx = this.renderer.root.ctx;

    // Root container - column layout
    const root = new BoxRenderable(ctx, {
      width: "100%",
      height: "100%",
      flexDirection: "column",
      backgroundColor: RGBA.fromHex("#000000"),
    });

    // Viewport takes all space except status bar
    this.viewport = new AsciiViewport(ctx, {
      flexGrow: 1,
      color: this.color,
    });

    // Status bar at bottom, 1 row tall
    this.statusBar = new StatusBar(ctx, {
      height: 1,
      flexShrink: 0,
    });

    root.add(this.viewport);
    root.add(this.statusBar);
    this.renderer.root.add(root);

    // Wire up keyboard input
    this.renderer.keyInput.on("keypress", (key: KeyEvent) => {
      this.handleKey(key);
    });
    this.renderer.keyInput.on("paste", event => {
      if (this.entry) this.appendEntry(event.text);
    });
  }

  private appendEntry(text: string) {
    const entry = this.entry!;
    if (/^[ -~]*$/.test(text)) entry.text = (entry.text + text).slice(0, 1024);
    const label = entry.save ? "Save preset name" : "Load name or .json path";
    this.viewport.prompt = ` ${label} (Enter / Esc)  ${entry.text}_`;
    this.renderer.requestRender();
  }

  private handleEntry(key: KeyEvent) {
    const entry = this.entry!;
    if (key.name === "return" || key.name === "escape") {
      this.entry = undefined;
      this.viewport.prompt = "";
      this.renderer.requestRender();
      if (key.name === "escape") return;
      const text = entry.text.trim();
      try {
        if (entry.save) {
          const path = savePreset(text, this.viewport.captureLook());
          this.viewport.notify(`Saved ${path}`);
        } else {
          const look = loadPreset(/\.json$/i.test(text) ? text : text + ".tui-cam.json");
          this.viewport.applyLook(look);
          this.viewport.notify(`Loaded ${look.name}`);
        }
      } catch (error) {
        const message = (error as NodeJS.ErrnoException).code === "EEXIST" ? "Name already exists" :
          error instanceof SyntaxError ? "Invalid JSON" : error instanceof Error ? error.message : String(error);
        this.viewport.notify(`Preset ${entry.save ? "save" : "load"} failed: ${message}`);
      }
    } else if (key.name === "backspace") {
      entry.text = entry.text.slice(0, -1);
      this.appendEntry("");
    } else if (!key.ctrl && !key.meta && key.sequence.length === 1) {
      this.appendEntry(key.sequence);
    }
  }

  private handleKey(key: KeyEvent): void {
    // Route Ctrl+C through the same finalization path as Q.
    if (key.ctrl && key.name === "c") {
      this.onAction("quit");
      return;
    }
    if (this.entry) return this.handleEntry(key);
    if (key.ctrl && (key.name === "v" || key.name === "b")) return;

    // Help overlay toggle
    if (this.helpVisible && key.name !== "h") {
      this.toggleHelp();
      return;
    }

    if (!key.ctrl && this.viewport.handleGalleryKey(key.name)) return;
    const editor = this.viewport.editor;
    if (!key.ctrl && editor.handle(key.name, this.viewport.preset)) {
      this.renderer.requestRender();
      return;
    }
    const action = getAction(key.name);
    if (action) {
      if (action === "save-preset" || action === "load-preset") {
        if (action === "save-preset" && this.viewport.gallery) {
          this.viewport.notify("Select a preset before saving");
          return;
        }
        this.entry = { save: action === "save-preset", text: "" };
        this.appendEntry("");
      } else if (action === "toggle-editor") {
        this.viewport.gallery = false;
        editor.visible = !editor.visible;
        this.renderer.requestRender();
      } else if (action === "save-png" || action === "copy-text" || action === "save-text") {
        void this.exportFrame(action);
      } else if (action === "toggle-booth") {
        this.viewport.toggleBooth();
      } else if (action === "toggle-fullscreen") {
        this.statusBar.visible = !this.statusBar.visible;
      } else if (action === "toggle-gallery") {
        this.viewport.cancelBooth();
        editor.visible = false;
        this.viewport.gallery = !this.viewport.gallery;
      } else if (action.startsWith("preset-")) {
        this.viewport.selectPreset(action.slice(7) as Preset);
      } else if (action === "toggle-help") {
        this.viewport.cancelBooth();
        this.toggleHelp();
      } else {
        this.onAction(action);
      }
    }
  }

  private async exportFrame(action: "save-png" | "copy-text" | "save-text"): Promise<void> {
    const cells = this.viewport.snapshot;
    if (!cells) {
      this.viewport.notify(this.viewport.gallery ? "Select a preset before exporting" : "Waiting for a frame");
      return;
    }
    try {
      if (action === "copy-text") {
        await copyText(frameText(cells));
        this.viewport.notify("Copied text to clipboard");
      } else {
        const path = action === "save-png" ? savePng(cells) : saveText(frameText(cells));
        this.viewport.notify(`Saved ${path}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.viewport.notify(`Export failed: ${message}`);
    }
  }

  private toggleHelp(): void {
    this.helpVisible = !this.helpVisible;

    if (this.helpVisible && !this.helpOverlay) {
      const ctx = this.renderer.root.ctx;
      this.helpOverlay = new BoxRenderable(ctx, {
        position: "absolute",
        top: 0,
        left: 2,
        width: 40,
        height: KEY_BINDINGS.length + 3,
        backgroundColor: RGBA.fromHex("#1a1a2e"),
        border: true,
        borderColor: RGBA.fromHex("#00ff88"),
        borderStyle: "rounded",
        title: "Controls",
        titleAlignment: "center",
        zIndex: 100,
      });
      this.helpOverlay.renderAfter = (buffer) => {
        const x = this.helpOverlay!.x + 2;
        let y = this.helpOverlay!.y + 1;
        const fg = RGBA.fromHex("#ffffff");
        const bg = RGBA.fromHex("#1a1a2e");

        for (const binding of KEY_BINDINGS) {
          const keyLabel = binding.key === "space" ? "SPACE" : binding.key.toUpperCase();
          buffer.drawText(`  ${keyLabel.padEnd(8)} ${binding.label}`, x, y, fg, bg);
          y++;
        }
        buffer.drawText("  1-9, 0   Select preset", x, y, fg, bg);
      };
      this.renderer.root.add(this.helpOverlay);
    }

    if (this.helpOverlay) {
      this.helpOverlay.visible = this.helpVisible;
      this.renderer.requestRender();
    }
  }

  updateFrame(frame: ProcessedFrame, time: number, source?: Frame): void {
    this.viewport.updateFrame(frame, time, source);
  }

  updateStatus(info: Partial<StatusInfo>): void {
    if (info.source !== undefined) this.viewport.screenCapture = info.source === "screen";
    if (info.mirror !== undefined) this.viewport.editor.mirror = info.mirror;
    this.statusBar.update(info);
  }

  setRamp(ramp: string): void {
    this.viewport.ramp = ramp;
  }

  getViewportSize(): { width: number; height: number } {
    return {
      width: this.viewport.width,
      height: this.viewport.height,
    };
  }

  start(): void {
    this.renderer.start();
  }

  destroy(): void {
    this.renderer.destroy();
  }
}
