import {
  type Camera,
  Color,
  FogExp2,
  type Group,
  type Mesh,
  type Object3D,
  PCFShadowMap,
  PMREMGenerator,
  type Scene,
  type ShaderMaterial,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from "three";

import { loadFilm } from "../finish/filmCurve";
import type { QualityLevel } from "../types";
import { createParkLights } from "./parkLights";
import type { Atmosphere } from "./sky";

export interface Lighting {
  group: Group;
  /** Takes the light from the finished park. Call once everything is in the scene. */
  settle(park: Object3D): void;
  update(camera: Camera): void;
  dispose(): void;
}

/** Eye height near the middle of the infield, where the light on players is measured. */
const MIDFIELD = new Vector3(0, 1.4, -12);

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
): { texture: Texture; free(): void } => {
  const generator = new PMREMGenerator(renderer);
  // Only the park counts, not whoever happens to be standing in it, and not the sun itself, which
  // already has a light of its own.
  const hidden = scene.children.filter((o) => o !== park && o.visible);
  hidden.forEach((o) => (o.visible = false));
  const sun = (sky.material as ShaderMaterial).uniforms.disc!;
  sun.value = 0;
  const previous = scene.environment;
  // Bounced once: the first picture lights the shaded stands that the second one records.
  const first = generator.fromScene(scene, 0.02, 0.5, 600, { position: MIDFIELD });
  scene.environment = first.texture;
  const second = generator.fromScene(scene, 0.02, 0.5, 600, { position: MIDFIELD });
  first.dispose();
  scene.environment = previous;
  sun.value = 1;
  hidden.forEach((o) => (o.visible = true));
  generator.dispose();
  return { texture: second.texture, free: () => second.dispose() };
};

export const createLighting = (
  scene: Scene,
  renderer: WebGLRenderer,
  quality: QualityLevel,
  a: Atmosphere,
  sky: Mesh,
): Lighting => {
  const { group, key, early, ambient, update } = createParkLights(quality, a);

  let environment: ReturnType<typeof environmentFrom> | null = null;
  let settled: Object3D | null = null;
  const before = {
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
  scene.environmentIntensity = ambient;
  const fog = new FogExp2(new Color(a.fogColor), a.fogDensity);
  scene.fog = fog;
  const settle = (park: Object3D): void => {
    settled = park;
    const old = environment;
    const ours = !old || scene.environment === old.texture;
    early.visible = true;
    scene.environmentIntensity = 1;
    environment = environmentFrom(renderer, scene, park, sky);
    early.visible = false;
    scene.environmentIntensity = ambient;
    if (ours) scene.environment = environment.texture;
    old?.free();
  };
  // The browser may drop everything on the GPU; three.js refills it all except drawn textures.
  const redraw = (): void => {
    if (settled) settle(settled);
  };
  renderer.domElement.addEventListener("webglcontextrestored", redraw);

  return {
    group,
    settle,
    update,
    dispose: () => {
      key.dispose();
      renderer.domElement.removeEventListener("webglcontextrestored", redraw);
      // A replacement park may already be up; leave what it set alone.
      if (!environment || scene.environment === environment.texture) {
        scene.environment = before.environment;
        scene.environmentIntensity = before.intensity;
        renderer.shadowMap.enabled = before.shadows;
        renderer.shadowMap.type = before.shadowType;
        renderer.toneMapping = before.curve;
      }
      if (scene.fog === fog) scene.fog = before.fog;
      environment?.free();
    },
  };
};
