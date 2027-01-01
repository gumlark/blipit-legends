import {
  type Camera,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Matrix4,
  type PerspectiveCamera,
  Raycaster,
  type Scene,
  Vector2,
  Vector3,
} from "three";

import { SHADOW_DEPTH } from "../ballShade";
import type { QualityLevel } from "../types";
import { type Atmosphere, ATMOSPHERES } from "./sky";

const SHADOW_SIZE: Record<QualityLevel, number> = {
  low: 1024,
  medium: 2048,
  high: 2048,
  ultra: 4096,
};
const LOW_NIGHT = 1.7;
/** What reaches the ground from the sky and the park, next to as much straight down from a light.
 * Measured on the dirt, in a player's shadow and beside it. */
const FROM_SKY = 1.42;
/** What a light that isn't in the scene gives the ground, and one that is, by how high it stands. */
const downFrom = (light: DirectionalLight): number =>
  light.parent ? (light.intensity * light.position.y) / light.position.length() : 0;
const LAMPS = ATMOSPHERES.night;

const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));

/** Both renderers fit the same field and light it with the same banks. Allocate all
 * the lights a sunset game will need before rehearsal, even while they are dark. */
export function createParkLights(
  scene: Scene,
  quality: QualityLevel,
  a: Atmosphere,
  darkens = false,
) {
  const group = new Group();
  const key = new DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.setScalar(SHADOW_SIZE[quality]);
  // Bias is a fraction of the shadow camera's depth. The former 0.0004
  // displaced close shadows 8.8 cm along the light, clear of a whole shoe.
  key.shadow.bias = -0.012 / (SHADOW_DEPTH - 1);
  key.shadow.normalBias = quality === "low" ? 0.016 : 0.011;
  group.add(key, key.target);
  // Stands in for the park's own light until `settle`, and for the picture that takes it.
  const early = new HemisphereLight();
  group.add(early);
  // Sunlit ground lights faces from below, or eyes disappear under every brim.
  const bounce = new HemisphereLight("#000000");
  group.add(bounce);
  // Banks on the other side of the park fill in, as they do at a real night game. A game that ends
  // at night has them from the start, since another light would call for new shaders all over.
  const fill = new DirectionalLight("#eaf0ff");
  fill.position.set(0.4, 0.6, 0.75);
  const back = new DirectionalLight("#eaf0ff");
  back.position.set(0.1, 0.7, -0.8);
  const night = a.floodlights > 0;
  if ((night || darkens) && quality !== "low") group.add(fill, back);
  const haze = new DirectionalLight(LAMPS.sunColor);
  haze.position.copy(LAMPS.sun);
  if (darkens) group.add(haze);

  const fog = new FogExp2(new Color(a.fogColor), a.fogDensity);
  scene.fog = fog;
  const toLight = new Matrix4();
  const fromLight = new Matrix4();
  const toSun = new Vector3();
  let current = a;
  let skyShare = 0;
  const light = (now: Atmosphere): void => {
    current = now;
    key.color.set(now.sunColor);
    key.intensity = now.sunPower;
    // Wider than this, the few samples of a soft edge come apart into dots.
    key.shadow.radius = 1 + 0.8 * now.night;
    early.color.set(now.skyLight);
    early.groundColor.set(now.ground);
    early.intensity = now.skyFill + 0.9;
    bounce.groundColor.set(now.bounceColor);
    bounce.intensity = now.bounce;
    fill.intensity = 1.5 * now.banks;
    back.intensity = 0.55 * now.banks;
    haze.intensity = now.haze;
    fog.color.set(now.fogColor);
    fog.density = now.fogDensity;
    // Low goes without the far banks; more light from all around keeps its stands visible.
    const more = quality === "low" ? 1 + (LOW_NIGHT - 1) * now.banks : 1;
    skyShare = now.environment * more;
    scene.environmentIntensity = skyShare;
    toSun.copy(now.sun);
    toLight.lookAt(toSun, new Vector3(), new Vector3(0, 1, 0));
    fromLight.copy(toLight).invert();
  };
  light(a);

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
    key.position.copy(centre).addScaledVector(toSun, SHADOW_DEPTH / 2);
    const lens = key.shadow.camera;
    if (lens.right !== radius) {
      lens.left = lens.bottom = -radius;
      lens.right = lens.top = radius;
      lens.near = 1;
      lens.far = SHADOW_DEPTH;
      lens.updateProjectionMatrix();
    }
  };

  return {
    group,
    key,
    early,
    fog,
    toSun,
    light,
    update,
    get current() {
      return current;
    },
    get ambient() {
      return skyShare;
    },
    get shade() {
      const straight = key.intensity * toSun.y;
      const others = downFrom(fill) + downFrom(back) + downFrom(haze);
      return straight / (straight + others + FROM_SKY * skyShare);
    },
    get direct() {
      return key.intensity / Math.max(1e-6, key.intensity + haze.intensity);
    },
    get night() {
      return current.night;
    },
  };
}
