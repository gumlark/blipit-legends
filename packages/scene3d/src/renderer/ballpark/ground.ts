import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  type Material,
  Mesh,
  MeshStandardMaterial,
  Path,
  RedFormat,
  Shape,
  ShapeGeometry,
  type Texture,
  Vector3,
  Vector4,
} from "three";
import { DataUtils } from "three";

import { penDirt, penEnds, penSpotAt } from "../../field/bullpen";
import { BAG_HALF, BAG_HEIGHT, bagInset, BASES, RUBBER } from "../../field/geometry";
import { FRESH_GROUND, type GroundCare } from "../../field/groundCare";
import { createCrumbs } from "./crumbs";
import type { ParkDesign } from "./design";
import { GROUND_DECLARATIONS, groundHeight, MOUND_CENTRE_Z, MOUND_RADIUS } from "./groundShader";
import { createHomePlate } from "./homePlate";
import { BULLPEN, distanceToWall, offsetPoint, stops, WALL } from "./layout";
import { MeshBuilder, type Point } from "./meshBuilder";
import type { Photos } from "./photos";
import { grassTrail } from "./trail";
import { createTurf, DOT, LEVELS, type TurfLook } from "./turf";
import { createWear, type Scuff } from "./wear";

/** `logos` is a row of two: what is painted on the grass on the third-base side, and on the first. */
export type GroundPictures = Pick<Photos, "grass" | "clay"> & { logos: Texture };

const RINGS = 14;
const SPOKES = 56;

/** Distance from the wall, in metres, for shading the warning track. */
const createWallMap = (): { texture: DataTexture; frame: Vector4 } => {
  const size = 160;
  const span = 190;
  const originX = -span / 2;
  const originZ = -span + 35;
  const data = new Uint16Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = originX + ((i + 0.5) / size) * span;
      const z = originZ + ((j + 0.5) / size) * span;
      data[j * size + i] = DataUtils.toHalfFloat(distanceToWall(x, z));
    }
  }
  const texture = new DataTexture(data, size, size, RedFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return { texture, frame: new Vector4(originX, originZ, 1 / span, 1 / span) };
};

const flatGeometry = (): BufferGeometry => {
  // Shapes live in x/y; y is -z here so the result faces up after the swap below.
  const outline = new Shape();
  WALL.forEach((w, i) => (i ? outline.lineTo(w.x, -w.z) : outline.moveTo(w.x, -w.z)));
  const hole = new Path();
  for (let i = SPOKES; i >= 0; i--) {
    const a = (i / SPOKES) * Math.PI * 2;
    const x = Math.cos(a) * MOUND_RADIUS;
    const y = -(MOUND_CENTRE_Z + Math.sin(a) * MOUND_RADIUS);
    if (i === SPOKES) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  outline.holes.push(hole);
  return new ShapeGeometry(outline).rotateX(-Math.PI / 2);
};

export const moundGeometry = (): BufferGeometry => {
  const positions: number[] = [0, groundHeight(0, MOUND_CENTRE_Z), MOUND_CENTRE_Z];
  const index: number[] = [];
  for (let r = 1; r <= RINGS; r++) {
    for (let s = 0; s < SPOKES; s++) {
      const a = (s / SPOKES) * Math.PI * 2;
      const x = Math.cos(a) * MOUND_RADIUS * (r / RINGS);
      const z = MOUND_CENTRE_Z + Math.sin(a) * MOUND_RADIUS * (r / RINGS);
      positions.push(x, r === RINGS ? 0 : groundHeight(x, z), z);
      const next = (s + 1) % SPOKES;
      const at = (ring: number, spoke: number): number =>
        ring ? 1 + (ring - 1) * SPOKES + spoke : 0;
      if (r === 1) index.push(0, at(1, next), at(1, s));
      else {
        index.push(at(r - 1, s), at(r - 1, next), at(r, next), at(r - 1, s), at(r, next), at(r, s));
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};

/** Behind the fence, where the floor of the bullpens begins, and how fine its grid is, metres. */
const PEN_FROM = 0.3;
const PEN_GRID = 0.3;

/** The floor of one bullpen with its mound, and at each point how far the dirt is. */
const penGeometry = (team: 0 | 1): BufferGeometry => {
  const along = stops(...penEnds(team), PEN_GRID);
  const across = stops(PEN_FROM, BULLPEN.depth, PEN_GRID);
  const positions: number[] = [];
  const dirt: number[] = [];
  for (const u of along)
    for (const out of across) {
      const [x, z] = offsetPoint(u, out);
      positions.push(x, groundHeight(x, z), z);
      dirt.push(penDirt(penSpotAt(team, [x, z])));
    }
  const index: number[] = [];
  const row = across.length;
  for (let i = 0; i < along.length - 1; i++)
    for (let k = 0; k < row - 1; k++) {
      const a = i * row + k;
      index.push(a, a + row, a + row + 1, a, a + row + 1, a + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("dirt", new BufferAttribute(new Float32Array(dirt), 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};

/** The shader's side of `GroundCare`, changed in place while the crew works. */
const careUniforms = () => ({
  careWorn: { value: new Vector4() },
  careSwept: { value: [new Vector4(), new Vector4()] },
  careWater: { value: new Vector3() },
  careBoxes: { value: new Vector3() },
});

const groundMaterial = (
  detail: Texture,
  pictures: GroundPictures,
  wall: ReturnType<typeof createWallMap>,
  design: ParkDesign,
  {
    bumps,
    bullpen,
    care,
    wetness,
    worn,
    turf,
    look,
  }: {
    bumps: boolean;
    bullpen: boolean;
    care: ReturnType<typeof careUniforms>;
    wetness: { value: number };
    worn: ReturnType<typeof createWear>;
    turf: IUniform<number>;
    look: boolean;
  },
): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (bullpen) material.defines = { ...material.defines, BULLPEN: "" };
  if (look && !bullpen)
    material.defines = {
      ...material.defines,
      TURF: DOT.toFixed(5),
      TURF_ENDS: (LEVELS - 1).toFixed(1),
    };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wetness = wetness;
    shader.uniforms.turfDot = turf;
    Object.assign(shader.uniforms, grassTrail);
    shader.uniforms.detailMap = { value: detail };
    shader.uniforms.grassPhoto = { value: pictures.grass };
    shader.uniforms.clayPhoto = { value: pictures.clay };
    if (!bullpen)
      Object.assign(shader.uniforms, care, worn.uniforms, { logoMap: { value: pictures.logos } });
    shader.uniforms.wallMap = { value: wall.texture };
    shader.uniforms.wallMapFrame = { value: wall.frame };
    shader.uniforms.mowing = { value: ["stripes", "checker", "diamond"].indexOf(design.mowing) };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vGround;
#ifdef BULLPEN
attribute float dirt;
varying float vDirt;
#endif`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vGround = position;
#ifdef BULLPEN
vDirt = dirt;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${GROUND_DECLARATIONS}`)
      .replace(
        "#include <map_fragment>",
        "diffuseColor.rgb = groundColor(vGround, cameraPosition - vGround);",
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gRough;")
      .replace(
        "#include <normal_fragment_maps>",
        bumps
          ? /* glsl */ `
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1);
        float fade = 1.0 - smoothstep(0.004, 0.03, length(fwidth(vGround.xz)));
        vec3 grad = sign(det) * (dFdx(gBump) * r1 + dFdy(gBump) * r2) * 0.012 * fade;
        // Near the horizon both can be nothing at all, and then it stays as it is.
        vec3 bumpy = abs(det) * normal - grad;
        if (dot(bumpy, bumpy) > 1e-20) normal = normalize(bumpy);`
          : "",
      );
  };
  return material;
};

/** First, second, third and the pitching rubber; home plate is `homePlate.ts`. */
export const basesGeometry = (): BufferGeometry => {
  const b = new MeshBuilder();
  const white = "#e9e6df";
  BASES.forEach(([x, z], i) => {
    const inward: Point = [x + bagInset(i + 1), 0, z];
    b.box(inward, [BAG_HALF, BAG_HEIGHT / 2, BAG_HALF], Math.PI / 4, white);
  });
  b.box(
    [RUBBER[0], groundHeight(...RUBBER) - 0.02, RUBBER[1] - 0.076],
    [0.305, 0.016, 0.076],
    0,
    white,
  );
  return b.build();
};

export interface Ground {
  group: Group;
  /** Shows the infield as the grounds crew and the players have left it by now. */
  tend(care: GroundCare): void;
  /** Shows the chalk and home plate as the game so far has left them. */
  wear(scuffs: readonly Scuff[]): void;
  plate(dirt: number, brushed?: number): void;
  /** Wets grass and dirt alike with this much rain, from 0 to 1. */
  soak(wetness: number): void;
  dispose(): void;
}

export type FieldMaterial = (...args: Parameters<typeof groundMaterial>) => Material;

export const createGround = (
  detail: Texture,
  pictures: GroundPictures,
  design: ParkDesign,
  bumps: boolean,
  look: TurfLook | null = null,
  surface: FieldMaterial = groundMaterial,
  plateMaterial?: Parameters<typeof createHomePlate>[0],
): Ground => {
  const wall = createWallMap();
  const wetness = { value: 0 };
  const care = careUniforms();
  const worn_ = createWear();
  const home = createHomePlate(plateMaterial);
  const tend = ({
    worn,
    lanes,
    reach,
    swept,
    wet,
    chalkedFrom,
    laneFrom,
    boxes,
  }: GroundCare): void => {
    care.careWorn.value.set(worn, lanes.before, lanes.after, reach);
    care.careSwept.value.forEach((side, i) => side.fromArray(swept[i]));
    care.careWater.value.set(wet[0], wet[1], chalkedFrom);
    care.careBoxes.value.set(boxes[0], boxes[1], laneFrom);
  };
  tend(FRESH_GROUND);
  const turf =
    look &&
    createTurf(
      {
        detailMap: { value: detail },
        logoMap: { value: pictures.logos },
        wallMap: { value: wall.texture },
        wallMapFrame: { value: wall.frame },
        mowing: { value: ["stripes", "checker", "diamond"].indexOf(design.mowing) },
        wetness,
      },
      look,
    );
  const dots = turf?.dots ?? { value: 0 };
  const crumbs =
    look &&
    createCrumbs(
      {
        detailMap: { value: detail },
        logoMap: { value: pictures.logos },
        wallMap: { value: wall.texture },
        wallMapFrame: { value: wall.frame },
        mowing: { value: 0 },
        wetness,
        careWater: care.careWater,
      },
      look,
      dots,
    );
  const [material, pens] = [false, true].map((bullpen) =>
    surface(detail, pictures, wall, design, {
      bumps,
      bullpen,
      care,
      wetness,
      worn: worn_,
      turf: dots,
      look: !!look,
    }),
  );
  const white = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const group = new Group();
  const parts = [
    new Mesh(flatGeometry(), material),
    new Mesh(moundGeometry(), material),
    new Mesh(basesGeometry(), white),
    new Mesh(penGeometry(0), pens),
    new Mesh(penGeometry(1), pens),
  ];
  // Only the raised bags and rubber can cast onto the playing surface.
  parts[2].castShadow = true;
  for (const mesh of parts) {
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  // The plate lies with the bases, with its own paint to get dirty on.
  parts[2].add(home.mesh);
  if (turf) {
    group.add(...turf.meshes);
    group.add(...crumbs!.meshes);
    parts[0].onBeforeRender = (...args) => {
      turf.place.apply(parts[0], args);
      crumbs!.place.apply(parts[0], args);
    };
  }
  return {
    group,
    tend,
    wear: worn_.paint,
    plate: home.show,
    soak: (share) => {
      wetness.value = Math.min(1, Math.max(0, share));
    },
    dispose: () => {
      home.dispose();
      worn_.dispose();
      turf?.dispose();
      crumbs?.dispose();
      parts.forEach((mesh) => mesh.geometry.dispose());
      material.dispose();
      pens.dispose();
      white.dispose();
      wall.texture.dispose();
    },
  };
};
