import type { BufferGeometry, Mesh, RawShaderMaterial, WebGLRenderer } from "three";
import { Group, PerspectiveCamera, Scene, Vector2 } from "three";
import { vi } from "vitest";

import { zoneBox } from "../../field/strikeZone";
import { ZoneView } from "./ZoneView";

export const HEIGHT = 720;
export const pitch = {
  release: 2,
  cross: 2.5,
  zone: zoneBox(1),
  at: (t: number) => [0.6 - (t - 2), 1.8 - (t - 2) ** 2 * 4, -17 + (t - 2) * 33] as const,
};

export const setUp = () => {
  const scene = new Scene();
  const view = new ZoneView(scene, { strike: "#ffcb66", ball: "#44cc88" });
  const camera = new PerspectiveCamera(1, 16 / 9, 0.3, 900);
  camera.position.set(-11, 8, -113);
  camera.lookAt(0, 0.9, -0.5);
  camera.updateMatrixWorld();
  const group = scene.children.find((child) => child instanceof Group)!;
  const [box, trail] = group.children as Mesh<BufferGeometry, RawShaderMaterial>[];
  const seen: { visible: boolean; trail: boolean; autoClear: boolean }[] = [];
  const renderer = {
    autoClear: true,
    getDrawingBufferSize: (into: Vector2) => into.set(1280, HEIGHT),
    getPixelRatio: () => 1,
    setRenderTarget: vi.fn(),
    render: () =>
      seen.push({ visible: group.visible, trail: trail.visible, autoClear: renderer.autoClear }),
  };
  const draw = (head: number | null, verdict: "strike" | "ball" | null) =>
    view.draw(renderer as unknown as WebGLRenderer, camera, { pitch, opacity: 0.5, head, verdict });
  return { scene, view, camera, group, box, trail, renderer, seen, draw };
};
