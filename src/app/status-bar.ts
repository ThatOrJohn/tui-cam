import { Renderable, type RenderableOptions } from "@opentui/core";
import { RGBA } from "@opentui/core";
import type { OptimizedBuffer } from "@opentui/core";
import type { RenderContext } from "@opentui/core";

export interface StatusInfo {
  preset: string;
  fps: number;
  targetFps: number;
  width: number;
  height: number;
  source: string;
  effect: string;
  ramp: string;
  isGpu: boolean;
  frameTimeMs: number;
  paused: boolean;
  mirror: boolean;
  supersample: boolean;
  debugInfo?: string;
}

export class StatusBar extends Renderable {
  private info: StatusInfo;
  private bgColor: RGBA;
  private fgColor: RGBA;
  private accentColor: RGBA;
  private cachedText = "";
  private dirty = true;

  constructor(ctx: RenderContext, options: RenderableOptions = {}) {
    super(ctx, { ...options, live: true });
    this.bgColor = RGBA.fromHex("#1a1a2e");
    this.fgColor = RGBA.fromHex("#aaaaaa");
    this.accentColor = RGBA.fromHex("#00ff88");
    this.info = {
      preset: "Classic",
      fps: 0,
      targetFps: 24,
      width: 0,
      height: 0,
      source: "mock",
      effect: "none",
      ramp: "standard",
      isGpu: false,
      frameTimeMs: 0,
      paused: false,
      mirror: false,
      supersample: false,
    };
  }
  update(info: Partial<StatusInfo>): void {
    Object.assign(this.info, info);
    this.dirty = true;
  }

  private buildText(): string {
    const info = this.info;
    const parts: string[] = [];

    if (info.source === "screen") parts.push("SCREEN 0");
    parts.push("TUI-CAM");
    if (info.source === "cam") parts.push("Camera");
    if (info.source.startsWith("mock")) parts.push(info.source.replace(/^mock/, "Mock"));
    const ended = info.source === "ended";
    if (ended) parts.push("Video End (Space replay)");
    if (info.source === "image") parts.push("Image");
    if (info.source === "video") parts.push("Video");
    parts.push(info.preset);
    if (!ended) parts.push(info.paused ? "⏸" : "▶");
    parts.push(`${info.width}x${info.height}`);
    if (!ended && info.source !== "image") parts.push(`${info.fps}fps`);
    parts.push(info.effect);
    if (["Classic", "Ghost", "Glitch"].includes(info.preset)) parts.push(info.ramp);
    if (info.mirror) parts.push("mirror");
    if (info.supersample) parts.push("SS");
    parts.push(info.isGpu ? "GPU" : "CPU");

    if (info.debugInfo) {
      parts.push(`{${info.debugInfo}}`);
    }

    return " " + parts.join(" | ") + " ";
  }

  protected override renderSelf(buffer: OptimizedBuffer): void {
    const { bgColor } = this;
    const w = this._widthValue || this.width;

    // Fill background
    buffer.fillRect(this._x, this._y, w, 1, bgColor);

    // Rebuild text only when status changed
    if (this.dirty) {
      this.cachedText = this.buildText();
      this.dirty = false;
    }

    // Draw text
    buffer.drawText(this.cachedText.slice(0, w), this._x, this._y, this.fgColor, bgColor);

    // Draw keybind hint on the right
    const hint = w >= this.cachedText.length + 51 ? " [Tab] styles [a] edit [f] full [h] help [q] quit " : " A edit  H help ";
    const hintX = this._x + w - hint.length;
    if (hintX > this._x + this.cachedText.length) {
      buffer.drawText(hint, hintX, this._y, this.accentColor, bgColor);
    } else if (w >= this.cachedText.length + 8) {
      buffer.drawText(" A edit ", this._x + w - 8, this._y, this.accentColor, bgColor);
    }
  }
}
