import {
  type Camera,
  Color,
  type Group,
  type Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  type ShaderMaterial,
  Vector3,
  type WebGLCubeRenderTarget,
  type WebGLRenderer,
} from "three";

import { loadFilm } from "../finish/filmCurve";
import { buildShaders } from "../scene/warmUp";
import type { QualityLevel } from "../types";
import { type BlendedLight, createBlendedLight } from "./blendedLight";
import { createParkLights } from "./parkLights";
import type { Atmosphere } from "./sky";

/** How bright one time of the evening is next to the one before. */
const DARKER = 0.5;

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
  const rig = createParkLights(scene, quality, a, darkens);
  const { group, key, early, fog, light, toSun, update } = rig;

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
    const [shown, before] = [scene.environment, rig.current];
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

  return {
    group,
    toSun,
    settle,
    light,
    surround,
    get shade() {
      return rig.shade;
    },
    get direct() {
      return rig.direct;
    },
    get night() {
      return rig.night;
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
