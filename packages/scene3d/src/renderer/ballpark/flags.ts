import {
  CanvasTexture,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  type IUniform,
  type Material,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
} from "three";

import { inkOn } from "../ink";
import type { ParkWeather, TeamLook } from "../types";
import type { ParkDesign } from "./design";
import { BATTERS_EYE, fenceAt, offsetPoint, stops } from "./layout";
import type { MeshBuilder, Point } from "./meshBuilder";
import { SECTIONS, TIERS } from "./stands";
import { pick } from "./variety";
import { windAlong } from "./wind";

export interface FlagInputs {
  map: Texture;
  wind: IUniform<Vector2>;
  fly: IUniform<number>;
  beat: IUniform<number>;
}

/** Flags of the home team around the park. They fly the way the game's own wind blows. */

export interface Flags {
  mesh: InstancedMesh;
  /** The wind at the moment on screen. Without weather there is none. */
  setWind(weather: Pick<ParkWeather, "windMph" | "windTowardDeg"> | null): void;
  /** `still` keeps them from waving. They go on showing where the wind blows. */
  update(time: number, still: boolean): void;
  dispose(): void;
}

interface Pole {
  foot: Point;
  height: number;
  /** Length and height of its flag. */
  flag: readonly [number, number];
}

/** How far a flag flies out, from 0, hanging down its pole, to 1, straight out. */
export const flying = (windMph: number): number =>
  1 - Math.exp(-((Math.max(0, windMph) / 8) ** 1.4));

/** Behind center field, where the cameras behind the plate see them, and round the roof. */
export const flagPoles = (): Pole[] => {
  const poles: Pole[] = [];
  for (const angle of [-0.15, -0.075, 0, 0.075, 0.15]) {
    const [x, z] = offsetPoint(fenceAt(angle), BATTERS_EYE.out + 0.1);
    // The middle one is the tallest.
    const height = BATTERS_EYE.top + (angle === 0 ? 11.5 : 8.6);
    poles.push({
      foot: [x, BATTERS_EYE.top - 0.1, z],
      height,
      flag: angle === 0 ? [6.4, 3.8] : [4.8, 2.9],
    });
  }
  const upper = TIERS.find((tier) => tier.name === "upper")!;
  const top = SECTIONS.find((section) => section.tier === upper)!.rows.at(-1)!;
  for (const u of stops(upper.from + 6, upper.to - 6, 34)) {
    const [x, z] = offsetPoint(u, top.out + 1.4);
    const roof = top.y + 5.2;
    poles.push({ foot: [x, roof, z], height: roof + 6, flag: [3.6, 2.2] });
  }
  return poles;
};

/** Two flags above each other: one in each of the team's colours. */
const paint = ({ primary, secondary, abbreviation }: TeamLook): CanvasTexture => {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 160;
  const pen = canvas.getContext("2d");
  if (pen) {
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.font = "800 46px Inter, 'Helvetica Neue', Arial, sans-serif";
    [
      [primary, secondary],
      [secondary, primary],
    ].forEach(([cloth, trim], i) => {
      pen.fillStyle = cloth!;
      pen.fillRect(0, i * 80, 128, 80);
      pen.fillStyle = trim!;
      pen.fillRect(0, i * 80, 128, 6);
      pen.fillRect(0, i * 80 + 74, 128, 6);
      pen.fillStyle = inkOn(cloth!);
      pen.fillText(abbreviation, 64, i * 80 + 41, 112);
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

/** Where a point of the cloth is, in metres from the top of its flag, `at` being 0 to 1 each way. */
const CLOTH = /* glsl */ `
attribute vec2 own;
uniform vec2 wind;
uniform float fly, beat;
vec3 cloth(vec2 at, vec2 size) {
  float drift = beat + own.x;
  // Gusts lift and drop it a little, and swing it to either side.
  float lift = clamp(fly * (1.0 + 0.13 * sin(drift * 0.31) + 0.07 * sin(drift * 0.83)), 0.0, 1.0);
  float turn = 0.16 * sin(drift * 0.23) * fly;
  vec2 along = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * wind;
  vec2 across = vec2(-along.y, along.x);
  float up = lift * 1.5708;
  // Ripples run from the pole to the loose end and grow on the way.
  float slope = (1.0 - at.y) * 1.3;
  float wave = sin(at.x * 8.0 - drift * 1.9 - slope) * 0.085 + sin(at.x * 15.0 - drift * 3.1 - slope * 1.7) * 0.03;
  wave *= at.x * smoothstep(0.0, 0.35, fly);
  // With no wind it hangs down its pole in folds.
  float fold = sin(at.x * 7.0 + own.x - 1.0 + at.y * 1.6) * 0.06 * (1.0 - lift) * smoothstep(0.0, 0.15, at.x);
  vec2 flat_ = along * at.x * mix(0.3, 1.0, sin(up)) + across * (wave + fold);
  float flutter = 0.03 * at.x * fly * sin(at.x * 6.0 - drift * 1.9);
  return vec3(flat_.x, (flutter - at.x * cos(up)), flat_.y) * size.x - vec3(0.0, (1.0 - at.y) * size.y, 0.0);
}`;

function clothMaterial({ map, wind, fly, beat }: FlagInputs) {
  const material = new MeshStandardMaterial({
    map,
    side: DoubleSide,
    roughness: 0.85,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wind, fly, beat });
    // The cloth moves on the graphics card, so the way it faces has to be worked out there too.
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${CLOTH}`)
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv.y = (vMapUv.y + own.y) * 0.5;")
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        vec2 size = vec2(instanceMatrix[0].x, instanceMatrix[1].y);
        vec3 here = cloth(uv, size);
        vec3 facing = cross(cloth(uv + vec2(0.02, 0.0), size) - here, cloth(uv + vec2(0.0, 0.02), size) - here);
        // three.js divides it by the size of the flag afterwards.
        vec3 objectNormal = normalize(facing) * vec3(size, 1.0);`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = here / vec3(size, 1.0);");
  };
  return material;
}

export const createFlags = (
  { seed, steel }: ParkDesign,
  home: TeamLook,
  metal: MeshBuilder,
  nativeCloth?: (inputs: FlagInputs) => Material,
): Flags => {
  const poles = flagPoles();
  const geometry = new PlaneGeometry(1, 1, 24, 5).translate(0.5, -0.5, 0);
  const own = new InstancedBufferAttribute(new Float32Array(poles.length * 2), 2);
  geometry.setAttribute("own", own);
  const map = paint(home);
  const wind = { value: new Vector2(0, -1) };
  const fly = { value: 0 };
  const beat = { value: 0 };
  const size = nativeCloth
    ? new InstancedBufferAttribute(new Float32Array(poles.length * 2), 2)
    : null;
  if (size) geometry.setAttribute("flagSize", size);
  const material = (nativeCloth ?? clothMaterial)({ map, wind, fly, beat });
  const mesh = new InstancedMesh(geometry, material, poles.length);
  mesh.name = "flags";
  // They move away from where their geometry says they are.
  mesh.frustumCulled = false;
  poles.forEach(({ foot: [x, y, z], height, flag: [long, tall] }, i) => {
    metal.beam([x, y, z], [x, height, z], 0.2, i < 5 ? "#d9dcdc" : steel);
    metal.box([x, height, z], [0.17, 0.17, 0.17], 0, "#d8b04a");
    mesh.setMatrixAt(
      i,
      new Matrix4().compose(
        new Vector3(x, height - 0.25, z),
        new Quaternion(),
        new Vector3(long, tall, 1),
      ),
    );
    size?.setXY(i, long, tall);
    own.setXY(i, pick(seed, i, 90) * 40, i % 2 ? 0 : 1);
  });

  let mph = 0;
  let last = 0;
  return {
    mesh,
    setWind: (weather) => {
      mph = weather?.windMph ?? 0;
      fly.value = flying(mph);
      wind.value.set(...windAlong(weather?.windTowardDeg ?? 0));
    },
    update: (time, still) => {
      // Counted up, so that a change of wind does not make the cloth jump.
      if (!still) beat.value += Math.min(0.25, Math.max(0, time - last)) * (0.8 + mph * 0.32);
      last = time;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
      map.dispose();
      mesh.dispose();
    },
  };
};
