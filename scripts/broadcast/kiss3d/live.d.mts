import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { SceneFrame } from "../../../packages/broadcast/src/renderer/scene/BroadcastScene";
export interface LiveTV {
  draw(scene: Scene, camera: PerspectiveCamera, sample: SceneFrame | null): boolean;
  dispose(): void;
}
export function attach(
  renderer: WebGLRenderer,
  signal: AbortSignal,
  report: (name: string) => void,
  recover: (error: unknown) => void,
): LiveTV;
