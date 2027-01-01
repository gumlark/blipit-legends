import {
  type Camera,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  type PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
} from "three";

import type { QualityLevel } from "../types";
import type { Atmosphere } from "./sky";

const SHADOW_SIZE: Record<QualityLevel, number> = {
  low: 1024,
  medium: 2048,
  high: 2048,
  ultra: 4096,
};
const SHADOW_DEPTH = 220;
const LOW_NIGHT = 1.7;

const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));

/** Preview light rig. Each renderer needs its own shadow camera and depth targets. */
export function createParkLights(quality: QualityLevel, a: Atmosphere) {
  const group = new Group();
  const key = new DirectionalLight(a.sunColor, a.sunPower);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(SHADOW_SIZE[quality]);
  // Bias is a fraction of the shadow camera's depth. The former 0.0004
  // displaced close shadows 8.8 cm along the light, clear of a whole shoe.
  key.shadow.bias = -0.012 / (SHADOW_DEPTH - 1);
  key.shadow.normalBias = quality === "low" ? 0.016 : 0.011;
  // Wider than this, the few samples of a soft edge come apart into dots.
  key.shadow.radius = a.floodlights > 0.8 ? 1.8 : 1;
  group.add(key, key.target);
  // Stands in for the park's own light until `settle`, and for the picture that takes it.
  const early = new HemisphereLight(a.skyLight, a.ground, a.skyFill + 0.9);
  group.add(early);
  // Sunlit ground lights faces from below, or eyes disappear under every brim.
  const bounce = new HemisphereLight("#000000", a.bounceColor, a.bounce);
  group.add(bounce);
  const night = a.floodlights > 0.8;
  // Low goes without the far banks below; more light from all around keeps its stands visible.
  const ambient = a.environment * (night && quality === "low" ? LOW_NIGHT : 1);
  if (night && quality !== "low") {
    // Banks on the other side of the park fill in, as they do at a real night game.
    const fill = new DirectionalLight("#eaf0ff", 1.5);
    fill.position.set(0.4, 0.6, 0.75);
    const back = new DirectionalLight("#eaf0ff", 0.55);
    back.position.set(0.1, 0.7, -0.8);
    group.add(fill, back);
  }

  const ray = new Raycaster();
  const centre = new Vector3();
  const corner = new Vector2();
  const samples = [
    [0, -0.1],
    [-1, -1],
    [1, -1],
    [-1, 0.25],
    [1, 0.25],
  ] as const;
  const hits = samples.map(() => new Vector3());
  const toLight = new Matrix4().lookAt(a.sun, new Vector3(), new Vector3(0, 1, 0));
  const fromLight = toLight.clone().invert();

  /** Covers what the camera can see of the field, no more, so shadows stay sharp. */
  const update = (camera: Camera): void => {
    centre.set(0, 0, 0);
    for (let i = 0; i < samples.length; i++) {
      const [x, y] = samples[i];
      const point = hits[i];
      // prettier-ignore
      ray.setFromCamera(corner.set(x, y), camera as PerspectiveCamera);
      const { origin, direction } = ray.ray;
      const reach = direction.y < -0.002 ? Math.min(190, -origin.y / direction.y) : 120;
      point.copy(direction).multiplyScalar(reach).add(origin);
      point.set(clamp(point.x, 95), 0, Math.min(35, Math.max(-125, point.z)));
      centre.addScaledVector(point, 1 / hits.length);
    }
    let spread = 0;
    for (const hit of hits) spread = Math.max(spread, hit.distanceTo(centre));
    // Coarse steps, so the shadow edges do not crawl while the camera drifts.
    const radius = Math.min(120, Math.max(14, Math.ceil((spread * 1.05) / 6) * 6));
    const texel = (radius * 2) / key.shadow.mapSize.x;
    centre.applyMatrix4(fromLight);
    centre.set(
      Math.round(centre.x / texel) * texel,
      Math.round(centre.y / texel) * texel,
      centre.z,
    );
    centre.applyMatrix4(toLight);
    key.target.position.copy(centre);
    key.position.copy(centre).addScaledVector(a.sun, SHADOW_DEPTH / 2);
    const lens = key.shadow.camera;
    if (lens.right !== radius) {
      lens.left = lens.bottom = -radius;
      lens.right = lens.top = radius;
      lens.near = 1;
      lens.far = SHADOW_DEPTH;
      lens.updateProjectionMatrix();
    }
  };

  function light(now: Atmosphere) {
    a = now;
    key.color.set(a.sunColor);
    key.intensity = a.sunPower;
    bounce.groundColor.set(a.bounceColor);
    bounce.intensity = a.bounce;
    toLight.lookAt(a.sun, new Vector3(), new Vector3(0, 1, 0));
    fromLight.copy(toLight).invert();
  }
  return { group, key, early, ambient, update, light };
}
