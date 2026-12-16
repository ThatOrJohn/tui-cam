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
  }

  private handleKey(key: KeyEvent): void {
    // Route Ctrl+C through the same finalization path as Q.
    if (key.ctrl && key.name === "c") {
      this.onAction("quit");
      return;
    }
    if (key.ctrl && (key.name === "v" || key.name === "b")) return;

    // Help overlay toggle
    if (this.helpVisible && key.name !== "h") {
      this.toggleHelp();
      return;
    }

    const action = getAction(key.name);
    if (action) {
      if (action === "save-png" || action === "copy-text" || action === "save-text") {
        void this.exportFrame(action);
      } else if (action === "toggle-booth") {
        this.viewport.toggleBooth();
      } else if (action === "toggle-fullscreen") {
        this.statusBar.visible = !this.statusBar.visible;
      } else if (action === "toggle-gallery") {
        this.viewport.cancelBooth();
        this.viewport.gallery = !this.viewport.gallery;
      } else if (action.startsWith("preset-")) {
        this.viewport.preset = action.slice(7) as Preset;
        this.viewport.gallery = false;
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
        top: 2,
        left: 2,
        width: 40,
        height: KEY_BINDINGS.length + 4,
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

  updateFrame(frame: ProcessedFrame, time: number): void {
    this.viewport.updateFrame(frame, time);
  }

  updateStatus(info: Partial<StatusInfo>): void {
    if (info.source !== undefined) this.viewport.screenCapture = info.source === "screen";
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
