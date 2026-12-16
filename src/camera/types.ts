import type { PersonMask } from "../pipeline/person.ts";

export interface Frame {
  mask?: PersonMask;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  timestamp: number;
}

export interface CameraSource {
  start(): Promise<void>;
  stop(): void;
  getFrame(): Frame | null;
  isRunning(): boolean;
}
