import { ATMOSPHERES } from "@blipit/scene3d/renderer/ballpark/sky";
import {
  BackSide,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Scene,
  SphereGeometry,
  type Texture,
  Vector3,
} from "three";

export type Light = "day" | "sunset" | "night";
type Probe = { texture: Texture; dispose(): void };
export type Capture = (scene: Scene) => Probe;

// Use the same two-pass field capture as ballpark/lighting. Each renderer owns
// its PMREM targets. Only the stationary ground, bag and lights enter the probe.
export function environment(scene: Scene, capture: Capture) {
  const geometry = new SphereGeometry(200, 32, 16);
  const vertices = geometry.getAttribute("position");
  const colors = new Float32BufferAttribute(new Float32Array(vertices.count * 3), 3);
  geometry.setAttribute("color", colors);
  const dome = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide }));
  dome.position.copy(midfield);
  let current: Probe | undefined;
  let last: Light | undefined;
  function clear() {
    scene.environment = null;
    current?.dispose();
    current = undefined;
    last = undefined;
  }
  return {
    settle(light: Light, ambient: number) {
      if (last === light) return;
      clear();
      const a = ATMOSPHERES[light];
      const horizon = new Color(a.horizon),
        top = new Color(a.zenith);
      const glow = new Color(a.glow),
        ray = new Vector3();
      for (let i = 0; i < vertices.count; i++) {
        ray.fromBufferAttribute(vertices, i).normalize();
        const y = Math.max(ray.y, 0),
          sun = Math.max(0, ray.dot(a.sun));
        const c = horizon.clone().lerp(top, y ** 0.52);
        // The directional key already represents the sun's disc.
        c.add(
          glow
            .clone()
            .multiplyScalar(
              light !== "night" ? 0.16 * sun ** 6 + 0.35 * sun ** 60 : 0.5 * Math.exp(-7 * y),
            ),
        );
        colors.setXYZ(i, c.r, c.g, c.b);
      }
      colors.needsUpdate = true;
      scene.add(dome);
      scene.environmentIntensity = 1;
      let first: Probe | undefined;
      try {
        first = capture(scene);
        scene.environment = first.texture;
        current = capture(scene);
        last = light;
      } finally {
        scene.remove(dome);
        scene.environment = current?.texture ?? null;
        scene.environmentIntensity = ambient;
        first?.dispose();
      }
    },
    clear,
    dispose() {
      clear();
      geometry.dispose();
      dome.material.dispose();
    },
  };
}
export const midfield = new Vector3(0, 1.4, -12);
