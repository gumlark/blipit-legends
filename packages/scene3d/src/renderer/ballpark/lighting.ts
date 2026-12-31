import {
  type Camera,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Matrix4,
  type Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  type ShaderMaterial,
  Vector2,
  Vector3,
  type WebGLCubeRenderTarget,
  type WebGLRenderer,
} from "three";

import { SHADOW_DEPTH } from "../ballShade";
import { loadFilm } from "../finish/filmCurve";
import { buildShaders } from "../scene/warmUp";
import type { QualityLevel } from "../types";
import { type BlendedLight, createBlendedLight } from "./blendedLight";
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
/** How bright one time of the evening is next to the one before. */
const DARKER = 0.5;
const LAMPS = ATMOSPHERES.night;

type SettleOptions = { signal?: AbortSignal; onProgress?: (fraction: number) => void };

export interface Lighting {
  group: Group;
  /**
   * Takes the light from the finished park, once for each of these. `show` changes the whole park
   * to one of them, and at the end back to what it was. Call once everything is in the scene. What
   * it draws with is built first, without holding up the page.
   */
  settle(
    park: Object3D,
    times: readonly Atmosphere[],
    show: (a: Atmosphere) => void,
    options: SettleOptions,
  ): Promise<void>;
  /** Changes to this light. Calls for no new shader, so it can be done during a game. */
  light(a: Atmosphere): void;
  /**
   * Lights everything with the park as it was in one of the `times`, and so much of the next one.
   */
  surround(time: number, share: number): void;
  /** Points at the main light, and goes on doing so when that moves. */
  readonly toSun: Vector3;
  /** How much of the light from there casts shadows, 0 to 1. The haze of the evening sky doesn't. */
  readonly direct: number;
  /** How much darker the ground is where the main light doesn't reach, 0 to 1. */
  readonly shade: number;
  /** From 0 by day to 1 under the lights. */
  readonly night: number;
  update(camera: Camera): void;
  dispose(): void;
}

/** Eye height near the middle of the infield, where the light on players is measured. */
const MIDFIELD = new Vector3(0, 1.4, -12);

/** No light from anywhere. */
const darkness = (generator: PMREMGenerator) => {
  const nothing = new Scene();
  nothing.background = new Color("#000000");
  return generator.fromScene(nothing);
};

/**
 * Photographs the finished park from the infield and lights everything with it: green from the
 * grass, shade from the stands, sky only from above. Lit by the sky alone, players glowed evenly
 * from every side, because no ground or stand ever got in its way.
 */
const environmentFrom = (
  renderer: WebGLRenderer,
  scene: Scene,
  park: Object3D,
  sky: Mesh,
  generator: PMREMGenerator,
  /** The park a little earlier, if there is a picture of that. */
  earlier?: WebGLCubeRenderTarget,
): WebGLCubeRenderTarget => {
  // Only the park counts, not whoever happens to be standing in it, and not the sun itself, which
  // already has a light of its own.
  const hidden = scene.children.filter((o) => o !== park && o.visible);
  hidden.forEach((o) => (o.visible = false));
  const sun = (sky.material as ShaderMaterial).uniforms.disc!;
  sun.value = 0;
  const previous = scene.environment;
  // Nothing moves in between, so all six sides of a picture share one drawing of the shadows.
  const redrawn = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  const take = () => {
    renderer.shadowMap.needsUpdate = true;
    return generator.fromScene(scene, 0.02, 0.5, 600, { position: MIDFIELD });
  };
  // Bounced once: the first picture lights the shaded stands that the second one records. One from
  // earlier in the evening does for that too, and saves half the time.
  // Lit by darkness instead of nothing, so that every picture is drawn with the same shaders.
  const dark = earlier ? null : darkness(generator);
  if (dark) scene.environment = dark.texture;
  const first = earlier ?? take();
  scene.environment = first.texture;
  const second = take();
  if (!earlier) first.dispose();
  dark?.dispose();
  scene.environment = previous;
  renderer.shadowMap.autoUpdate = redrawn;
  sun.value = 1;
  hidden.forEach((o) => (o.visible = true));
  return second;
};

export const createLighting = (
  scene: Scene,
  renderer: WebGLRenderer,
  quality: QualityLevel,
  a: Atmosphere,
  sky: Mesh,
  /** Whether it gets dark during the game. */
  darkens = false,
): Lighting => {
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

  let pictures: WebGLCubeRenderTarget[] = [];
  let blended: BlendedLight | null = null;
  let around: { time: number; share: number } = { time: 0, share: 0 };
  /** Has its own shaders already, for the first pictures. */
  let generator: PMREMGenerator | null = null;
  let resettle: (() => void) | null = null;
  const replaced = {
    environment: scene.environment,
    intensity: scene.environmentIntensity,
    fog: scene.fog,
    shadows: renderer.shadowMap.enabled,
    shadowType: renderer.shadowMap.type,
    curve: renderer.toneMapping,
  };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // Every light level here assumes this curve; without it the park looks grey and flat.
  loadFilm(renderer);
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

  const isOurs = (): boolean =>
    scene.environment === blended?.texture ||
    pictures.some(({ texture }) => texture === scene.environment);
  const surround = (time: number, share: number): void => {
    around = { time, share };
    const [now, next] = [pictures[time], pictures[time + 1]];
    if (!now) return;
    if (!next) {
      scene.environment = now.texture;
      return;
    }
    blended ??= createBlendedLight(renderer, now);
    blended.blend(now.texture, next.texture, share);
    scene.environment = blended.texture;
  };
  const photograph = (
    park: Object3D,
    times: readonly Atmosphere[],
    show: (a: Atmosphere) => void,
  ): void => {
    resettle = () => photograph(park, times, show);
    const old = pictures;
    const ours = !old.length || isOurs();
    const [shown, before] = [scene.environment, current];
    early.visible = true;
    pictures = [];
    const tools = generator ?? new PMREMGenerator(renderer);
    for (const time of times) {
      show(time);
      const earlier = pictures.at(-1);
      scene.environmentIntensity = earlier ? DARKER : 1;
      pictures.push(environmentFrom(renderer, scene, park, sky, tools, earlier));
    }
    tools.dispose();
    generator = null;
    early.visible = false;
    show(before);
    scene.environment = shown;
    if (ours) surround(around.time, around.share);
    old.forEach((picture) => picture.dispose());
  };
  const settle: Lighting["settle"] = async (park, times, show, options) => {
    generator = new PMREMGenerator(renderer);
    const dark = darkness(generator);
    const { environment } = scene;
    const others = scene.children.filter((o) => o !== park && o.visible);
    others.forEach((o) => (o.visible = false));
    early.visible = true;
    scene.environment = dark.texture;
    // Runs up to its first wait at once, so the scene is as it was before anybody else sees it.
    const camera = new PerspectiveCamera();
    const built = buildShaders(renderer, { scene, camera, into: dark, ...options });
    scene.environment = environment;
    others.forEach((o) => (o.visible = true));
    try {
      await built;
    } finally {
      dark.dispose();
    }
    photograph(park, times, show);
  };
  // The browser may drop everything on the GPU; three.js refills it all except drawn textures.
  const redraw = (): void => resettle?.();
  renderer.domElement.addEventListener("webglcontextrestored", redraw);

  const ray = new Raycaster();
  const centre = new Vector3();
  const corner = new Vector2();
  const point = new Vector3();

  /** Covers what the camera can see of the field, no more, so shadows stay sharp. */
  const update = (camera: Camera): void => {
    const hits: Vector3[] = [];
    for (const [x, y] of [
      [0, -0.1],
      [-1, -1],
      [1, -1],
      [-1, 0.25],
      [1, 0.25],
    ] as const) {
      // prettier-ignore
      ray.setFromCamera(corner.set(x, y), camera as PerspectiveCamera);
      const { origin, direction } = ray.ray;
      const reach = direction.y < -0.002 ? Math.min(190, -origin.y / direction.y) : 120;
      point.copy(direction).multiplyScalar(reach).add(origin);
      point.set(clamp(point.x, 95), 0, Math.min(35, Math.max(-125, point.z)));
      hits.push(point.clone());
    }
    centre.set(0, 0, 0);
    hits.forEach((p) => centre.addScaledVector(p, 1 / hits.length));
    const spread = Math.max(...hits.map((p) => p.distanceTo(centre)));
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
    toSun,
    settle,
    light,
    surround,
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
    update,
    dispose: () => {
      generator?.dispose();
      key.shadow.map?.dispose();
      key.dispose();
      renderer.domElement.removeEventListener("webglcontextrestored", redraw);
      // A replacement park may already be up; leave what it set alone.
      if (!pictures.length || isOurs()) {
        scene.environment = replaced.environment;
        scene.environmentIntensity = replaced.intensity;
        renderer.shadowMap.enabled = replaced.shadows;
        renderer.shadowMap.type = replaced.shadowType;
        renderer.toneMapping = replaced.curve;
      }
      if (scene.fog === fog) scene.fog = replaced.fog;
      pictures.forEach((picture) => picture.dispose());
      blended?.dispose();
    },
  };
};

const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));
