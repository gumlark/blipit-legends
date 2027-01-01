import { BackSide, Color, FogExp2, Mesh, type Scene, type Texture } from "three";
import {
  asin,
  atan,
  clamp,
  log,
  max,
  mix,
  normalize,
  positionGeometry,
  pow,
  smoothstep,
  step,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, PMREMGenerator, type WebGPURenderer } from "three/webgpu";

import { contactNodes } from "../scene/contactNodes";
import type { Ballpark, CreateBallpark } from "../types";
import { createPark } from ".";
import { seatNodes, spectatorNodes } from "./crowd/spectatorNodes";
import { flagNodes } from "./flagNodes";
import type { Lighting } from "./lighting";
import { createParkLights } from "./parkLights";
import { fieldNodes } from "./previewNodes";
import { environment, midfield } from "./probe";
import { ATMOSPHERES } from "./sky";
import { stadiumNodes } from "./stadiumNodes";

type Options = Omit<Parameters<CreateBallpark>[0], "renderer" | "scene">;

// The photograph already went through a display curve. Undo the broadcast
// knee before applying that curve with the rest of the picture, as in sky.ts.
function skyMaterial(photo: Texture, sky: (typeof ATMOSPHERES)["day"]) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  const way = normalize(varying(positionGeometry));
  const angle = atan(way.z, way.x).sub(Math.atan2(sky.sun.z, sky.sun.x));
  const uv = vec2(angle.div(2 * Math.PI).add(0.5), asin(clamp(way.y, 0, 1)).div(Math.PI / 2));
  const image = clamp(texture(photo, uv).rgb, 0, 0.985);
  const knee = log(max(image.oneMinus().mul(2), vec3(0.01)))
    .mul(-0.5)
    .add(0.5);
  const light = pow(mix(image, knee, step(0.5, image)).div(0.18 ** -0.3), vec3(1 / 1.3));
  material.colorNode = mix(
    uniform(new Color(sky.fogColor)).rgb,
    light,
    smoothstep(-0.01, 0.07, way.y),
  );
  return material;
}

function previewLights(
  scene: Scene,
  renderer: WebGPURenderer,
  { quality, timeOfDay }: Options,
  photo: Texture | null,
): Lighting {
  let sky = ATMOSPHERES[timeOfDay];
  const lights = createParkLights(quality, sky);
  const before = scene.fog;
  scene.fog = new FogExp2(new Color(sky.fogColor), sky.fogDensity);
  const probe = environment(scene, (park) => {
    const generator = new PMREMGenerator(renderer);
    try {
      return generator.fromScene(park, 0.02, 0.5, 600, { position: midfield, size: 128 });
    } finally {
      generator.dispose();
    }
  });
  probe.dome.scale.setScalar(2.5);
  probe.dome.material.depthWrite = false;
  probe.dome.renderOrder = -10;
  const visibleSky = photo ? new Mesh(probe.dome.geometry, skyMaterial(photo, sky)) : probe.dome;
  visibleSky.renderOrder = -10;
  visibleSky.scale.copy(probe.dome.scale);
  visibleSky.frustumCulled = false;
  return {
    group: lights.group,
    update(camera) {
      lights.update(camera);
      visibleSky.position.setFromMatrixPosition(camera.matrixWorld);
    },
    get toSun() {
      return sky.sun;
    },
    get night() {
      return sky.night;
    },
    get direct() {
      return sky.sunPower / Math.max(1e-6, sky.sunPower + sky.haze);
    },
    get shade() {
      const direct = sky.sunPower * sky.sun.y;
      return direct / Math.max(1e-6, direct + sky.environment * 1.42 + sky.banks);
    },
    light(now) {
      sky = now;
      lights.light(now);
      if (scene.fog instanceof FogExp2) {
        scene.fog.color.set(now.fogColor);
        scene.fog.density = now.fogDensity;
      }
    },
    // The preview takes one environment probe and updates direct light continuously.
    surround() {},
    async settle() {
      probe.settle(timeOfDay, lights.ambient);
      lights.early.visible = false;
      lights.group.add(visibleSky);
    },
    dispose() {
      if (visibleSky !== probe.dome) visibleSky.material.dispose();
      probe.dispose();
      lights.key.dispose();
      scene.fog = before;
    },
  };
}

/** The TV path changes the shaders. Stadium construction, visibility, pose
 * batches and the board all use the same assembly as the supported renderer. */
export function previewPark(
  scene: Scene,
  renderer: WebGPURenderer,
  options: Options,
): Promise<Ballpark> {
  return createPark({
    ...options,
    scene,
    drawing: {
      lights: (sky) => previewLights(scene, renderer, options, sky),
      ground: fieldNodes,
      flags: flagNodes,
      seat: seatNodes,
      spectator: spectatorNodes,
      contact: contactNodes,
      stadium: stadiumNodes,
    },
  });
}
