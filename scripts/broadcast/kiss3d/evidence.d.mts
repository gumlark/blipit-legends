import type { WebGLRenderer } from "three";
import type { SceneFrame } from "../../../packages/broadcast/src/renderer/scene/BroadcastScene";
export function fallbackEvidence(
  renderer: WebGLRenderer,
  contactOf: (script: SceneFrame["script"]) => number,
): (sample: SceneFrame | null) => void;
