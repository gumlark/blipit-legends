import type { Camera, Material, PerspectiveCamera, Scene } from "three";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from "three";

import type { GroundPoint, Vec3 } from "../../field/geometry";
import { sampleBall } from "../../timeline/sampling";
import type { PlayScript } from "../../timeline/types";
import { layTrail, layTreads } from "../ballpark/trail";
import { type Puff, puffsBetween } from "./dust";
import { ScuffView } from "./scuffView";
import { treadsAt } from "./treads";

/** What the day does to dust. */
export interface DustAir {
  /** Metres a second, blowing toward. */
  wind: GroundPoint;
  /** 0 dry to 1 soaked. */
  wetness: number;
}

/** Seconds that the longest puff lasts. */
const LONGEST = 1.85;
/** The most soft clouds in the air at once. */
const LIMIT = 128;
/** Soft clouds in a puff on every setting but Low. */
const FULL = 5;
/** Wind at knee height, as a share of the wind over the park. */
const NEAR_GROUND = 0.35;
const CLAY = [0.36, 0.235, 0.155];
const CHALK = [0.82, 0.82, 0.8];

const chance = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** One soft cloud: where, how wide, and how much of what is behind it shows. */
export interface Cloud {
  at: [number, number, number];
  radius: number;
  alpha: number;
}

/** What one of a puff's clouds looks like `age` seconds after it was raised, or null once gone. */
export const cloudOf = (
  { t, at, along, force, chalk, shoe }: Puff,
  n: number,
  age: number,
  { wind, wetness }: DustAir,
): Cloud | null => {
  const seed = t * 7.3 + n * 3.1;
  const [a, b, c] = [chance(seed), chance(seed + 1), chance(seed + 2)];
  const life = (0.6 + 1.0 * force) * (0.7 + 0.45 * a);
  const k = age / life;
  // Wet clay clumps. Chalk is dry powder on top of it.
  const loose = Math.max(0, 1 - wetness * (chalk ? 0.8 : 1.7));
  if (k < 0 || k >= 1 || loose === 0) return null;
  const thrown = (1 - Math.exp(-4 * age)) / 4;
  const spread = (0.45 + 0.9 * force) * thrown;
  const way = b * Math.PI * 2;
  const height = (0.05 + 0.34 * force * c) * (1 - Math.exp(-7 * age)) * (1 - 0.45 * k * k);
  return {
    at: [
      at[0] + along[0] * thrown + Math.cos(way) * spread + wind[0] * NEAR_GROUND * age,
      at[1] + 0.03 + height,
      at[2] + along[1] * thrown + Math.sin(way) * spread + wind[1] * NEAR_GROUND * age,
    ],
    radius: (0.08 + 0.23 * force) * (0.5 + 0.9 * Math.sqrt(k)),
    alpha:
      (0.13 + 0.26 * force) * (shoe ? 1.8 : 1) * loose * Math.min(1, age / 0.05) * (1 - k) ** 1.4,
  };
};

/** How much of a cloud may stay when it is right in front of the ball. */
const BEFORE_BALL = 0.25;

/** What a cloud keeps of itself, 0 to 1, so that `eye` still sees the ball through it. */
export const keepClear = ({ at, radius }: Cloud, eye: Vec3, ball: Vec3): number => {
  const way = [ball[0] - eye[0], ball[1] - eye[1], ball[2] - eye[2]];
  const to = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const far = Math.hypot(...way) || 1;
  const depth = (to[0] * way[0] + to[1] * way[1] + to[2] * way[2]) / far;
  if (depth > far + radius) return 1;
  const off = Math.sqrt(Math.max(0, Math.hypot(...to) ** 2 - depth * depth)) / radius;
  return BEFORE_BALL + (1 - BEFORE_BALL) * Math.min(1, off * off);
};

const materialOf = (): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({
    roughness: 1,
    transparent: true,
    depthWrite: false,
  });
  material.customProgramCacheKey = () => "dust";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        attribute vec4 cloud;
        attribute vec4 tint;
        varying vec4 vTint;
        varying vec3 vPuff;
        varying float vLow;`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        // Always turned to the camera.
        vec3 across = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 upward = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 transformed = cloud.xyz + (across * position.x + upward * position.y) * cloud.w;
        vTint = tint;
        vPuff = vec3(position.xy, fract(cloud.w * 91.7 + tint.r) * 6.0);
        vLow = transformed.y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        varying vec4 vTint;
        varying vec3 vPuff;
        varying float vLow;`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        float edge = max(0.0, 1.0 - dot(vPuff.xy, vPuff.xy));
        float curl = sin(vPuff.x * 4.1 + vPuff.z) * sin(vPuff.y * 4.7 - vPuff.z)
          + 0.5 * sin(vPuff.x * 9.3 - vPuff.z * 2.0) * sin(vPuff.y * 8.1 + vPuff.z);
        diffuseColor.rgb = vTint.rgb;
        // It thins out toward the ground, where a flat cloud would show a straight cut.
        diffuseColor.a = vTint.a * edge * edge * (1.0 + 0.45 * curl) * smoothstep(-0.02, 0.1, vLow);`,
      );
  };
  return material;
};

/** The dust and chalk in the air, in one drawing, and in none while there isn't any. */
export class DustView {
  readonly mesh: Mesh<InstancedBufferGeometry, Material>;
  private readonly cloud = new InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4);
  private readonly tint = new InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4);
  /** What stays behind once the dust has blown away. */
  readonly scuffs: ScuffView;

  constructor(
    private readonly scene: Scene,
    /** Soft clouds in one puff. With fewer, each is thicker. */
    private readonly clouds = FULL,
    drawing?: { cloud: () => Material; scuff: () => Material },
  ) {
    const square = new PlaneGeometry(2, 2);
    // Lit as the ground is, whichever way it is seen from.
    const normal = square.getAttribute("normal");
    for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
    const geometry = new InstancedBufferGeometry();
    geometry.index = square.index;
    geometry.setAttribute("position", square.getAttribute("position"));
    geometry.setAttribute("normal", normal);
    geometry.setAttribute("cloud", this.cloud.setUsage(DynamicDrawUsage));
    geometry.setAttribute("tint", this.tint.setUsage(DynamicDrawUsage));
    geometry.instanceCount = 0;
    this.mesh = new Mesh(geometry, drawing?.cloud() ?? materialOf());
    this.mesh.name = "dust";
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.scuffs = new ScuffView(scene, drawing?.scuff());
  }

  update(script: PlayScript, time: number, air: DustAir, camera?: Camera): void {
    this.scuffs.update(script, time);
    layTrail(script.ball, time);
    layTreads(camera ? treadsAt(script, time) : [], camera as PerspectiveCamera | undefined);
    const ball = camera && sampleBall(script, time);
    const eye = camera?.position.toArray();
    let count = 0;
    for (const puff of puffsBetween(script, time - LONGEST, time)) {
      const color = puff.chalk ? CHALK : CLAY;
      for (let n = 0; n < this.clouds && count < LIMIT; n++) {
        const cloud = cloudOf(puff, n, time - puff.t, air);
        if (!cloud) continue;
        const share = ball && eye ? keepClear(cloud, eye, ball) : 1;
        this.cloud.setXYZW(count, ...cloud.at, cloud.radius);
        this.tint.setXYZW(
          count,
          color[0],
          color[1],
          color[2],
          share * cloud.alpha * (1 + 0.2 * (FULL - this.clouds)),
        );
        count++;
      }
    }
    this.mesh.visible = count > 0;
    this.mesh.geometry.instanceCount = count;
    if (count) this.cloud.needsUpdate = this.tint.needsUpdate = true;
  }

  dispose(): void {
    this.scuffs.dispose();
    layTrail([], 0);
    layTreads([]);
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
