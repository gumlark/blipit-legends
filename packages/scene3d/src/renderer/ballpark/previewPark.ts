import { BackSide, Mesh, type Scene, type Texture } from "three";
import {
  asin,
  atan,
  clamp,
  dot,
  exp,
  floor,
  fract,
  log,
  max,
  mix,
  normalize,
  positionGeometry,
  pow,
  reference,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import {
  MeshBasicNodeMaterial,
  type Node,
  PMREMGenerator,
  type WebGPURenderer,
} from "three/webgpu";

import { contactNodes } from "../scene/contactNodes";
import type { Ballpark, CreateBallpark } from "../types";
import { createPark } from ".";
import { flatNodes, seatNodes, spectatorNodes } from "./crowd/spectatorNodes";
import { flagNodes } from "./flagNodes";
import { homePlateNodes } from "./homePlateNodes";
import type { Lighting } from "./lighting";
import { createParkLights } from "./parkLights";
import { fieldNodes } from "./previewNodes";
import { environment, midfield } from "./probe";
import { ATMOSPHERES, skyInputs } from "./sky";
import { stadiumNodes } from "./stadiumNodes";

type Options = Omit<Parameters<CreateBallpark>[0], "renderer" | "scene">;

/** The visible dome follows the current play. The environment probe has its own
 * painted sky and never samples the photographed sun. */
export function skyMaterial(u: ReturnType<typeof skyInputs>["uniforms"]) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  const way = normalize(varying(positionGeometry));
  const up = clamp(way.y, 0, 1);
  const sun = uniform(u.sun.value);
  const earth = uniform(u.earth.value).rgb;
  const glow = uniform(u.glow.value).rgb;
  const cloud = uniform(u.cloud.value).rgb;
  const night = reference("value", "float", u.night);
  const cover = reference("value", "float", u.cover);
  const murk = reference("value", "float", u.murk);
  const detail = u.detailMap.value;
  const puff = (p: Node<"vec2">) =>
    texture(detail, p)
      .b.mul(0.55)
      .add(texture(detail, p.mul(2.3).add(0.4)).b.mul(0.28))
      .add(texture(detail, p.mul(5.1).add(0.7)).b.mul(0.17));

  // The horizon, sun, clouds and stars under the photograph, as in sky.ts.
  const near = max(dot(way, sun), 0);
  const haze = exp(up.mul(-7));
  const gradient = mix(uniform(u.horizon.value).rgb, uniform(u.zenith.value).rgb, pow(up, 0.52));
  const halo = pow(near, 6).mul(0.16).add(pow(near, 60).mul(0.35));
  const disc = smoothstep(0.9994, 0.9998, near).mul(12).mul(night.oneMinus());
  const sky = gradient
    .add(glow.mul(mix(halo, haze.mul(0.5), night)))
    .add(vec3(1, 0.95, 0.85).mul(disc));
  const p = way.xz.div(up.add(0.16)).mul(0.085);
  const n = puff(p);
  const amount = smoothstep(0.95, 1.2, n.add(0.12).add(cover)).mul(smoothstep(0.02, 0.2, up));
  const lit = clamp(
    n
      .sub(puff(p.add(sun.xz.mul(0.012))))
      .mul(3.2)
      .add(0.62),
    0.25,
    1.15,
  );
  const cell = floor(way.xz.div(up.add(0.35)).mul(210));
  const star = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453));
  const shine = step(0.9975, star)
    .mul(star.sub(0.997))
    .mul(90)
    .mul(night)
    .mul(amount.oneMinus())
    .mul(up)
    .mul(step(0.02, up));
  let color = mix(sky, cloud.mul(lit), amount.mul(0.86)).add(shine);
  if (u.photo.value) {
    // Keep the photograph facing west even once the main light switches to the lamps.
    const angle = atan(way.z, way.x).sub(atan(sun.z, sun.x));
    const uv = vec2(angle.div(2 * Math.PI).add(0.5), asin(up).div(Math.PI / 2));
    const image = clamp(texture(u.photo.value, uv).rgb, 0, 0.985);
    const knee = log(max(image.oneMinus().mul(2), vec3(0.01)))
      .mul(-0.5)
      .add(0.5);
    const light = pow(mix(image, knee, step(0.5, image)).div(0.18 ** -0.3), vec3(1 / 1.3));
    const taken = light.mul(uniform(u.tint.value).rgb);
    const bright = pow(dot(taken, vec3(0.3, 0.5, 0.2)), 0.45);
    const over = way.xz.div(up.add(0.22)).mul(0.16);
    const shade = texture(detail, over.mul(0.31).add(0.6)).b.mul(0.2);
    const layer = bright.mul(puff(over).mul(0.42).add(0.44).sub(shade));
    const veil = reference("value", "float", u.veil).mul(0.92);
    const cloudy = mix(taken, cloud.mul(vec3(0.93, 0.97, 1.05)).mul(layer), veil);
    const real = reference("value", "float", u.real);
    color = mix(color, mix(earth, cloudy, smoothstep(-0.01, 0.07, way.y)), real);
  }
  const mist = mix(color, earth, murk.mul(0.75).mul(haze));
  material.colorNode = mix(earth, mist, smoothstep(-0.04, 0, way.y));
  return material;
}

function previewLights(
  scene: Scene,
  renderer: WebGPURenderer,
  { quality, timeOfDay }: Options,
  photo: Texture | null,
  detail: Texture,
): Lighting {
  const sky = ATMOSPHERES[timeOfDay];
  const before = {
    fog: scene.fog,
    intensity: scene.environmentIntensity,
    environment: scene.environment,
  };
  const lights = createParkLights(scene, quality, sky, timeOfDay === "sunset");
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
  const visible = skyInputs(detail, sky, photo);
  const visibleSky = new Mesh(probe.dome.geometry, skyMaterial(visible.uniforms));
  visibleSky.renderOrder = -10;
  visibleSky.scale.copy(probe.dome.scale);
  visibleSky.frustumCulled = false;
  return {
    group: lights.group,
    update(camera) {
      lights.update(camera);
      visibleSky.position.setFromMatrixPosition(camera.matrixWorld);
    },
    toSun: lights.toSun,
    get night() {
      return lights.night;
    },
    get direct() {
      return lights.direct;
    },
    get shade() {
      return lights.shade;
    },
    light(now) {
      lights.light(now);
      visible.light(now);
    },
    // The preview takes one environment probe and updates direct light continuously.
    surround() {},
    async settle() {
      probe.settle(timeOfDay, lights.ambient);
      lights.early.visible = false;
      lights.group.add(visibleSky);
    },
    dispose() {
      visibleSky.material.dispose();
      probe.dispose();
      lights.key.dispose();
      if (scene.fog === lights.fog) {
        scene.fog = before.fog;
        scene.environmentIntensity = before.intensity;
        scene.environment = before.environment;
      }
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
      lights: (sky, detail) => previewLights(scene, renderer, options, sky, detail),
      ground: fieldNodes,
      plate: homePlateNodes,
      flags: flagNodes,
      seat: seatNodes,
      spectator: spectatorNodes,
      flatSpectator: flatNodes,
      contact: contactNodes,
      stadium: stadiumNodes,
    },
  });
}
