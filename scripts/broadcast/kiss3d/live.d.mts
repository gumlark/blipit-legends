import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { ZoneShow } from "@blipit/scene3d/renderer/zone/zoneShow";
import type { SceneFrame } from "../../../packages/broadcast/src/renderer/scene/BroadcastScene";
export interface LiveTV {
  draw(
    scene: Scene,
    camera: PerspectiveCamera,
    sample: SceneFrame | null,
    show: ZoneShow | null,
  ): boolean;
  stats(): { calls: number; triangles: number };
  setPaint(callback?: (canvas: HTMLCanvasElement) => void): void;
  dispose(): void;
}
export function attach(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  signal: AbortSignal,
  report: (name: string) => void,
  recover: (error: unknown) => void,
): Promise<LiveTV>;
