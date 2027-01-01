import type { Material, Scene } from "three";
import {
  Color,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from "three";

import { groundHeight } from "../../field/ground";
import type { PlayScript } from "../../timeline/types";
import { type Mark, marksUntil, type Puff, puffsBetween } from "./dust";

/** The most marks and the most thrown crumbs at once: more than any one play leaves. */
export const MOST_MARKS = 700;
export const MOST_CLODS = 500;
/** Seconds that a thrown crumb is followed: by then it has long come down and lies there. */
const CLOD_FLIGHT = 1;
/** Seconds back that crumbs are still shown where they came to lie. */
const CLODS_LIE = 8;
/** Crumbs that a hard push throws; a light one throws fewer. */
const THROWN = 14;
const G = 9.81;

const chance = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export interface Clod {
  at: [number, number, number];
  size: number;
}

/** Where the `n`th crumb of a puff is `age` seconds after it was thrown: falling, then lying there. */
export const clodOf = ({ t, at, along, force }: Puff, n: number, age: number): Clod => {
  const seed = t * 11.7 + n * 5.3;
  const [a, b, c, d] = [0, 1, 2, 3].map((k) => chance(seed + k)) as [
    number,
    number,
    number,
    number,
  ];
  const way = a * Math.PI * 2;
  const spread = (0.3 + 1.4 * b) * force;
  // Thrown the way the puff goes, which is faster than the cloud that hangs after it.
  const [vx, vz] = [along[0] * (1 + 2.5 * c) + Math.cos(way) * spread, along[1] * (1 + 2.5 * c) + Math.sin(way) * spread]; // prettier-ignore
  const vy = (0.5 + 2.4 * d) * (0.3 + force);
  const down = (vy + Math.sqrt(vy * vy + 2 * G * 0.03)) / G;
  const flown = Math.min(age, down);
  const size = 0.004 + 0.009 * b * b * (0.4 + force);
  const [x, z] = [at[0] + vx * flown, at[2] + vz * flown];
  const ground = groundHeight(x, z) + size * 0.4;
  return {
    at: [x, age >= down ? ground : Math.max(ground, at[1] + 0.03 + vy * age - (G / 2) * age * age), z], // prettier-ignore
    size,
  };
};

const markMaterial = (): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: false });
  // Pressed into the ground: always a hair before it.
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -2;
  material.customProgramCacheKey = () => "scuff";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 press;\nvarying vec2 vPress;\nvarying vec2 vSpot;") // prettier-ignore
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPress = press;\nvSpot = position.xz * 2.0;"); // prettier-ignore
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPress;\nvarying vec2 vSpot;")
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        // Damp clay from below shows dark in the dent, and a shoe's studs darker still.
        float rim = length(vSpot);
        float dent = (1.0 - smoothstep(0.6, 1.0, rim)) * 0.62;
        vec2 stud = fract(vSpot * vec2(2.0, 3.5) + 0.5) - 0.5;
        float studs = vPress.y * (1.0 - smoothstep(0.16, 0.3, length(stud))) * (1.0 - smoothstep(0.7, 0.95, rim));
        // A pale lip of crumbs where it has been pushed up.
        float lip = smoothstep(0.55, 0.8, rim) * (1.0 - smoothstep(0.85, 1.0, rim)) * step(0.0, vSpot.y);
        diffuseColor.rgb = mix(vec3(0.07, 0.033, 0.017), vec3(0.3, 0.17, 0.1), lip);
        diffuseColor.a = vPress.x * clamp(dent + studs * 0.5 + lip * 0.35, 0.0, 0.8);`,
      );
  };
  return material;
};

const UP = new Vector3(0, 1, 0);

/** The marks in the dirt and the crumbs thrown over it, as the play has left them by now. */
export class ScuffView {
  readonly marks: InstancedMesh<PlaneGeometry, Material>;
  readonly clods: InstancedMesh<IcosahedronGeometry, MeshStandardMaterial>;
  private readonly press = new InstancedBufferAttribute(new Float32Array(MOST_MARKS * 2), 2);
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly place = new Vector3();
  private readonly size = new Vector3();

  constructor(
    private readonly scene: Scene,
    mark: Material = markMaterial(),
  ) {
    const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    flat.setAttribute("press", this.press.setUsage(DynamicDrawUsage));
    this.marks = new InstancedMesh(flat, mark, MOST_MARKS);
    this.marks.name = "scuffs";
    this.marks.receiveShadow = true;
    const clay = new MeshStandardMaterial({ roughness: 1, color: new Color(0.2, 0.11, 0.062), flatShading: true }); // prettier-ignore
    this.clods = new InstancedMesh(new IcosahedronGeometry(1, 0), clay, MOST_CLODS);
    this.clods.name = "clods";
    for (const mesh of [this.marks, this.clods]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  update(script: PlayScript, time: number): void {
    // The newest are kept, should there ever be more than there is room for.
    const marks = marksUntil(script, time).slice(-MOST_MARKS);
    marks.forEach((mark, i) => this.press.setXY(i, this.setMark(i, mark), Number(mark.cleat)));
    let clods = 0;
    const puffs = puffsBetween(script, time - CLODS_LIE, time);
    for (let p = puffs.length - 1; p >= 0 && clods < MOST_CLODS; p--) {
      const puff = puffs[p]!;
      if (puff.chalk) continue;
      const age = time - puff.t;
      for (let n = 0; n < Math.round(puff.force * THROWN) && clods < MOST_CLODS; n++) {
        const { at, size } = clodOf(puff, n, Math.min(age, CLOD_FLIGHT));
        this.turn.setFromAxisAngle(UP, n * 2.4 + puff.t);
        this.matrix.compose(
          this.place.set(...at),
          this.turn,
          this.size.set(size, size * 0.7, size),
        );
        this.clods.setMatrixAt(clods++, this.matrix);
      }
    }
    this.show(this.marks, marks.length);
    this.show(this.clods, clods);
    if (marks.length) this.press.needsUpdate = true;
  }

  private setMark(i: number, { at: [x, z], yaw, long, wide, deep }: Mark): number {
    this.turn.setFromAxisAngle(UP, yaw);
    this.place.set(x, groundHeight(x, z) + 0.001, z);
    this.matrix.compose(this.place, this.turn, this.size.set(wide, 1, long));
    this.marks.setMatrixAt(i, this.matrix);
    return deep;
  }

  private show(mesh: InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.marks, this.clods]) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as MeshStandardMaterial).dispose();
      mesh.dispose();
    }
  }
}
