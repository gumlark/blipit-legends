import type { JerseyStripes, PlayerFeatures } from "@blipit/league";
import RAPIER from "@dimforge/rapier3d-compat";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  type Bone,
  Box3,
  type Mesh,
  type MeshStandardMaterial,
  NoBlending,
  Quaternion,
  Raycaster,
  ShaderLib,
  SkinnedMesh,
  Texture,
  TextureLoader,
  Vector3,
} from "three";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { Vec3 } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import type { Physique } from "../../motion/physique";
import rest from "../../motion/skeletonRest.json";
import { BONES, type SolvedPose } from "../../motion/types";
import { sub } from "../../motion/vec";
import { fallAt, letFall } from "../../physics/gearFall";
import { GEAR_SHAPES } from "../../physics/gearShapes";
import { comingOn, goingOff, LIFTS, movedBy, type Placed, SETTLES } from "../../timeline/worn";
import { DUGOUT, dugoutCentre, offsetPoint, wallAt } from "../ballpark/layout";
import { STATIONS } from "../cameras/stations";
import type { CharacterLibrary, CharacterSpec } from "../types";
import { loadCharacterLibrary } from ".";
import { alongArm } from "./alongArm";
import { assemble, DECAL_RECTS, decalAt } from "./assemble";
import { type CharacterAssets, type Level, loadCharacterAssets, type PartGeometry } from "./assets";
import { Casting } from "./casting";
import { chooseLevel, gripOffset } from "./character";
import { slump } from "./crown";
import { createDecals, DECAL_TILES, decalInks } from "./decals";
import { EXPRESSIONS } from "./expression";
import { withoutHair } from "./features/skull";
import {
  ballplayerOffsets,
  bellyOffsets,
  frameOf,
  girthOf,
  girthOffsets,
  waistOf,
  waistOffsets,
} from "./frame";
import { settleHead } from "./head";
import { createIdentity } from "./identity";
import { contrasting, createOutfit, letterColor, trimmingOf } from "./outfit";
import people from "./people.json";
import { CharacterRig, MIRRORED_BONES, RIG_BONES, ZONES } from "./rig";
import { applyShapes } from "./shape";
import { shelfGloves } from "./shelfGloves";
import { HatLining, SKULL } from "./tuck";

const FOLDER = path.resolve("public/broadcast/characters");
const LEVELS: Level[] = ["near", "mid", "far"];

const player: CharacterSpec = {
  id: "player-1",
  kind: "player",
  look: { primary: "#14305e", secondary: "#c8102e", home: true, abbreviation: "HAW" },
  jerseyName: "Rivera",
  jerseyNumber: "27",
  head: "cap",
  glove: "none",
  throws: "R",
  catcherGear: false,
};
const catcher: CharacterSpec = { ...player, head: "mask", glove: "mitt", catcherGear: true };

const CAP_TILE = Object.keys(DECAL_TILES).indexOf("cap");

const pose = (turns: Partial<Record<string, Quaternion>> = {}): SolvedPose =>
  ({
    pelvisPosition: rest.bones.pelvis.position,
    rotations: Object.fromEntries(
      BONES.map((name) => [name, (turns[name] ?? new Quaternion()).toArray()]),
    ),
  }) as unknown as SolvedPose;

const visible = (library: CharacterLibrary, spec: CharacterSpec, metres = 1) => {
  const character = library.create(spec);
  character.setDistance(metres);
  const meshes: SkinnedMesh[] = [];
  character.object.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh && o.visible) meshes.push(o as SkinnedMesh);
  });
  return { character, meshes };
};
const triangles = (meshes: SkinnedMesh[]) =>
  meshes.reduce((n, m) => n + m.geometry.index!.count / 3, 0);

const serveFiles = () => {
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(FOLDER, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => {
    const image = Object.assign(new Image(), { width: 1024, height: 1024 });
    return new Texture(image);
  });
};

let assets: CharacterAssets;
let library: CharacterLibrary;
beforeAll(async () => {
  await RAPIER.init();
  serveFiles();
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/" });
  library = await loadCharacterLibrary({ quality: "high", baseUrl: "/" });
});
afterAll(() => {
  library.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the glove and all other kit when the hand lifts the cap, even across detail changes", () => {
  const pitcher = library.create({ ...player, glove: "field" });
  try {
    for (const lifted of [true, false, true, false]) {
      pitcher.setCapLifted!(lifted);
      for (const metres of [1, 20, 100]) {
        pitcher.setDistance(metres);
        const kit = pitcher.object.children.find(
          (mesh): mesh is SkinnedMesh =>
            mesh instanceof SkinnedMesh && mesh.visible && mesh.geometry.hasAttribute("decal"),
        )!;
        const { index, drawRange, attributes } = kit.geometry;
        const full = index!.array;
        const other = full.filter((i) => attributes.decal.getZ(i) !== CAP_TILE);
        expect(other.length).toBeLessThan(full.length);
        const drawn = full.subarray(drawRange.start, drawRange.start + drawRange.count);
        const expected = lifted ? other : full;
        expect(drawn.length).toBe(expected.length);
        expect(drawn.every((value, i) => value === expected[i])).toBe(true);
      }
    }
  } finally {
    pitcher.dispose();
  }
});

it("packs spare gear with its final colours and marks only loose pieces as moving", async () => {
  const { playerNodes } = await import("../ballpark/previewNodes");
  const native = await loadCharacterLibrary(
    { quality: "high", baseUrl: "/" },
    {
      ...playerNodes,
      kit: (...args) => {
        const moving = playerNodes.kit(...args);
        moving.opacity = 0;
        moving.blending = NoBlending;
        return moving;
      },
      shelfKit: playerNodes.kit,
    },
  );
  const places = [{ base: [0, 1, 0], yaw: 0, pose: "pocket", tone: 0.7 }] as const;
  const gloves = native.shelfGloves!(places)!;
  const original = library.shelfGloves!(places)!;
  const cap = native.looseGear!(player.look!, { head: "cap" })!;
  try {
    expect(gloves.material.opacity).toBe(1);
    expect(cap.material.opacity).toBe(0);
    for (const mesh of [gloves, cap]) {
      expect(mesh.material).toHaveProperty("isNodeMaterial", true);
      const { color, trim } = mesh.geometry.attributes;
      expect("data" in color && "data" in trim && color.data === trim.data).toBe(true);
    }
    for (const key of ["color", "trim"]) {
      const packed = gloves.geometry.getAttribute(key);
      const source = original.geometry.getAttribute(key);
      for (const i of [0, Math.floor(source.count / 2), source.count - 1]) {
        for (let k = 0; k < source.itemSize; k++)
          expect(packed.getComponent(i, k)).toBe(source.getComponent(i, k));
      }
    }
  } finally {
    for (const mesh of [gloves, original, cap]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    native.dispose();
  }
});

it("fits every native TV kit into eight vertex buffers without changing the rig or lettering", async () => {
  const { playerNodes } = await import("../ballpark/previewNodes");
  const native = await loadCharacterLibrary({ quality: "high", baseUrl: "/" }, playerNodes);
  try {
    for (const metres of [1, 20, 100]) {
      const supported = visible(library, player, metres);
      const trial = visible(native, player, metres);
      expect(trial.meshes.length).toBeGreaterThan(0);
      expect(trial.meshes).toHaveLength(supported.meshes.length);
      for (const [i, mesh] of trial.meshes.entries()) {
        const attributes = Object.entries(mesh.geometry.attributes);
        const streams = new Set(attributes.map(([, a]) => ("data" in a ? a.data : a)));
        expect(streams.size).toBeLessThanOrEqual(8);
        const original = supported.meshes[i].geometry;
        expect(mesh.geometry.index?.count).toBe(original.index?.count);
        for (const [name, attr] of attributes) {
          const source = original.getAttribute(
            name === "tangent" && original.hasAttribute("along") ? "along" : name,
          );
          expect(attr.count).toBe(source.count);
          for (const j of [0, Math.floor(attr.count / 2), attr.count - 1]) {
            for (let k = 0; k < source.itemSize; k++) {
              expect(attr.getComponent(j, k)).toBe(source.getComponent(j, k));
            }
          }
        }
      }
      supported.character.dispose();
      trial.character.dispose();
    }
  } finally {
    native.dispose();
  }
});

it.each([
  { head: "mask" as const },
  { head: "hockey" as const },
  { head: "helmet" as const, earFlap: "l" as const },
  { head: "helmet" as const, earFlap: "r" as const },
  { head: "cap" as const },
])("rests a loose $head ($earFlap) on the ground where physics leaves it", (worn) => {
  const mesh = library.looseGear!(player.look!, worn)!;
  expect(mesh.geometry.hasAttribute("skinWeight")).toBe(false);
  // Marked as moving by itself: the park streaks behind it when the camera swings, not the thing.
  expect(mesh.material).toHaveProperty("blending", NoBlending);
  const way = letFall(RAPIER, {
    gear: worn.head,
    mirrored: "earFlap" in worn && worn.earFlap === "r",
    size: 1,
    from: { at: [12, 1.2, -30], turn: [0, 0, 0, 1] },
    velocity: [1, 0, 1],
    spin: [2, 1, 0],
    // Nobody near it.
    limbs: () => [{ from: [0, 0, 0], to: [0, 1, 0], radius: 0.1 }],
  });
  let step = way.next();
  while (!step.done) step = way.next();
  const { at, turn } = fallAt(step.value.way, Infinity);
  slump(mesh.geometry, step.value.crown?.slice(-GEAR_SHAPES.crown.points.length));
  mesh.position.fromArray(at);
  mesh.quaternion.fromArray(turn);
  mesh.updateMatrixWorld();
  const { position } = mesh.geometry.attributes;
  const heights = Array.from({ length: position.count }, (_, i) => {
    const { x, y, z } = new Vector3()
      .fromBufferAttribute(position, i)
      .applyMatrix4(mesh.matrixWorld);
    return y - groundHeight(x, z);
  });
  // The shapes that fall are a little simpler than what is drawn.
  expect(Math.min(...heights)).toBeGreaterThan(-0.012);
  expect(Math.min(...heights)).toBeLessThan(0.012);
  expect(Math.max(...heights)).toBeLessThan(0.36);
});

describe.each(["mask", "hockey"] as const)("the way of a %s over the head", (gear) => {
  const near = () => assets.levels.get("near")!;
  /** How far the straps reach into the helmet, and all the rest into the face, at that moment. */
  const inTheWay = () => {
    const shell = near().get("catcher_helmet")!;
    const outside = new HatLining(
      shell.position,
      shell.index.filter((_, i) => ZONES[shell.zone[shell.index[i - (i % 3)]]] === "helmet"),
    );
    const bare = withoutHair([...assets.faces.values()][0].heads.get("near")!);
    const face = new HatLining(bare.position, bare.index);
    const parts = { mask: ["mask"], hockey: ["hockey_shell", "hockey_cage"] }[gear];
    return (placed: Placed) => {
      let [strap, rest] = [0, 0];
      for (const { count, position, zone } of parts.map((part) => near().get(part)!))
        for (let i = 0; i < count; i++) {
          const spot = position.subarray(3 * i, 3 * i + 3) as unknown as Vec3;
          const [x, y, z] = sub(movedBy(gear, placed, spot), SKULL);
          const inside = (what: HatLining) => {
            const reach = what.reach(x, y, z);
            return reach === Infinity ? 0 : reach - Math.hypot(x, y, z);
          };
          if (gear === "mask" && ZONES[zone[i]] === "strap")
            strap = Math.max(strap, inside(outside));
          else rest = Math.max(rest, inside(face));
        }
      return { strap, rest };
    };
  };
  it.each([
    ["on", SETTLES, comingOn],
    ["off", LIFTS, goingOff],
  ] as const)("goes %s around the helmet, and past nose and chin", (_, lasts, way) => {
    const measure = inTheWay();
    for (let s = 0; s <= lasts + 1e-6; s += lasts / 30) {
      const { strap, rest } = measure(way(gear, s));
      // Elastic is stretched over the helmet, and sits this far in it on the head as well.
      expect(strap, `straps at ${s.toFixed(2)} s`).toBeLessThan(0.016);
      expect(rest, `the rest at ${s.toFixed(2)} s`).toBeLessThan(0.005);
    }
  });
});

describe.each(["pocket", "fingers", "wrist"] as const)("dugout fielding gloves, %s out", (pose) => {
  it.each(["ultra", "high", "medium", "low"] as const)(
    "rests the player model on both shelves at %s",
    (quality) => {
      const model = assets.levels
        .get(quality === "low" || quality === "medium" ? "mid" : "near")!
        .get("glove")!;
      const places = ([0, 1] as const).map((team) => {
        const mid = dugoutCentre(team);
        const [x, z] = offsetPoint(mid, DUGOUT.back - 0.16);
        const wall = wallAt(mid);
        return {
          base: [x, 1.49, z] as const,
          yaw: Math.atan2(-wall.nx, -wall.nz),
          pose,
          tone: team * 0.8,
        };
      });
      const mesh = shelfGloves(assets, quality, places)!;
      const { geometry, material } = mesh;
      const { position, color, trim, uv } = geometry.attributes;
      expect("normalMap" in material && material.normalMap).toBe(assets.textures.kitNormal);
      expect(geometry.index!.count).toBe(model.index.length * places.length);
      expect(geometry.hasAttribute("skinWeight")).toBe(false);
      expect(position.count).toBe(2 * model.count);
      expect(color.getX(0)).not.toBe(color.getX(model.count));
      for (const [team, place] of places.entries()) {
        const base = new Vector3(...place.base);
        const bounds = new Box3();
        const support = new Box3();
        const first = team * model.count;
        const hide = color.array.slice(3 * first, 3 * (first + model.count));
        const reds = hide.filter((_, i) => i % 3 === 0);
        expect(Math.min(...reds)).toBeLessThan(Math.max(...reds) * 0.4);
        expect(trim.getX(first)).not.toEqual(color.getX(first));
        expect(uv.array.slice(2 * first, 2 * (first + model.count))).toEqual(model.uv);
        for (let i = first; i < first + model.count; i++) {
          const point = new Vector3()
            .fromBufferAttribute(position, i)
            .sub(base)
            .applyAxisAngle(new Vector3(0, 1, 0), -place.yaw);
          bounds.expandByPoint(point);
          if (point.y < 0.003) support.expandByPoint(point);
        }
        expect(bounds.min.y).toBeCloseTo(0, 5);
        expect(support.max.x - support.min.x).toBeGreaterThan(0.06);
        expect(support.max.z - support.min.z).toBeGreaterThan(0.06);
        // A cubby has 32 cm of depth and 31 cm between the boards.
        expect(Math.max(-bounds.min.z, bounds.max.z)).toBeLessThan(0.16);
        // Empty gloves sit well below the neighbouring 22 cm helmet crowns.
        expect(bounds.max.y).toBeLessThan(0.18);
        expect(Math.max(-bounds.min.x, bounds.max.x)).toBeLessThan(0.155);
        expect(bounds.max.x - bounds.min.x).toBeGreaterThan(bounds.max.y);
        const camera = new Vector3().fromArray(
          team === 0 ? STATIONS.low_first : STATIONS.low_third,
        );
        const ray = new Raycaster(
          camera,
          base
            .clone()
            .add(new Vector3(0, 0.1, 0))
            .sub(camera)
            .normalize(),
        );
        const hit = ray.intersectObject(mesh)[0]!;
        expect(hit.face!.a).toBeGreaterThanOrEqual(first);
        expect(hit.face!.a).toBeLessThan(first + model.count);
      }
      geometry.dispose();
      material.dispose();
    },
  );
});

it("skips a missing equipment model without changing the player library", () => {
  expect(
    shelfGloves({ ...assets, levels: new Map() }, "high", [
      { base: [0, 0, 0], yaw: 0, pose: "pocket", tone: 0 },
    ]),
  ).toBeNull();
  expect(library.shelfGloves?.([])).toBeNull();
});

describe("shipped models", () => {
  it("hold the same parts at every level, bound to real bones with whole weights", () => {
    const names = [...assets.levels.get("near")!.keys()].sort();
    for (const level of LEVELS) {
      const parts = assets.levels.get(level)!;
      expect([...parts.keys()].sort()).toEqual(names);
      for (const [name, part] of parts) {
        expect(part.index.length, `${name} ${level}`).toBeGreaterThan(0);
        expect(Math.max(...part.skinIndex)).toBeLessThan(RIG_BONES.length);
        for (let i = 0; i < part.count; i++) {
          const sum = part.skinWeight.subarray(i * 4, i * 4 + 4).reduce((a, b) => a + b, 0);
          expect(Math.abs(sum - 1)).toBeLessThan(0.02);
        }
      }
    }
  });

  it("bend every joint of every finger", () => {
    const hand = assets.levels.get("near")!.get("hand")!;
    const used = new Set([...hand.skinIndex].filter((_, i) => hand.skinWeight[i] > 0.3));
    for (const finger of ["thumb", "index", "middle", "ring", "pinky"]) {
      for (const joint of [1, 2, 3]) {
        const name = `${finger}_${joint}_l`;
        expect(used.has(RIG_BONES.indexOf(name)), name).toBe(true);
      }
    }
  });

  it("give at least 26 players and 4 veterans a face of their own at every level", () => {
    expect(people.filter((p) => !p.veteran).length).toBeGreaterThanOrEqual(26);
    expect(people.filter((p) => p.veteran).length).toBeGreaterThanOrEqual(4);
    for (const { face } of people) {
      const { heads } = assets.faces.get(face)!;
      expect([...heads.keys()].sort(), face).toEqual([...LEVELS].sort());
      for (const head of heads.values()) expect(head.index.length).toBeGreaterThan(0);
    }
  });
});

describe("outfit", () => {
  it("covers the ear that is asked for, whichever hand throws, with the letter the right way", () => {
    for (const throws of ["L", "R"] as const)
      for (const earFlap of ["l", "r"] as const) {
        const spec: CharacterSpec = { ...player, head: "helmet", throws, earFlap };
        const outfit = createOutfit(spec, createIdentity(spec));
        const pieces = outfit.kit.filter((p) => p.part === "helmet");
        const { position, decal } = assemble(
          assets.levels.get("near")!,
          pieces,
          outfit,
          {},
          true,
        ).attributes;
        const lowest = { l: Infinity, r: Infinity };
        // The letter is laid on by how far left or right of the middle a spot is.
        const letter: [x: number, u: number][] = [];
        for (let i = 0; i < position.count; i++) {
          const side = position.getX(i) > 0 ? "l" : "r";
          lowest[side] = Math.min(lowest[side], position.getY(i));
          const [u, v] = [decal.getX(i), decal.getY(i)];
          if (decal.getZ(i) === CAP_TILE && Math.max(Math.abs(u), Math.abs(v)) < 0.5)
            letter.push([position.getX(i), u]);
        }
        expect(lowest[earFlap]).toBeLessThan(lowest[earFlap === "l" ? "r" : "l"] - 0.02);
        letter.sort(([a], [b]) => a - b);
        expect(letter.length).toBeGreaterThan(5);
        // The wearer's right is where a reader starts.
        expect(letter[0][1]).toBeLessThan(letter[letter.length - 1][1]);
      }
  });
});

describe("dirt", () => {
  it("reaches the cloth, and leaves the bat clean", async () => {
    serveFiles();
    const library = await loadCharacterLibrary({
      quality: "high",
      baseUrl: "/",
      rosters: [],
      signal: new AbortController().signal,
    });
    const { character, meshes } = visible(library, { ...player, head: "helmet" });
    character.setBat([0, 1, 0], null as never);
    character.setDirt?.({ worn: 0.2, hip: 0.7, chest: 0.1 });
    const uniforms: Record<string, { value: unknown }> = {};
    const shader = { uniforms, vertexShader: "", fragmentShader: "" };
    const kit = meshes.map((m) => m.material as MeshStandardMaterial);
    kit.forEach((material) => material.onBeforeCompile(shader as never, null as never));
    expect(uniforms.dirt.value).toEqual(new Vector3(0.2, 0.7, 0.1));
    const bats: Mesh[] = [];
    character.object.traverse((o) => {
      if ((o as Mesh).isMesh && !(o as SkinnedMesh).isSkinnedMesh) bats.push(o as Mesh);
    });
    expect(bats).toHaveLength(1);
    const { rest: heights } = bats[0].geometry.attributes;
    for (let i = 0; i < heights.count; i++) expect(heights.getY(i)).toBeGreaterThan(1.5);
    library.dispose();
  });
});

describe("shapes", () => {
  it("never writes to the stored part, which everyone shares", () => {
    const jersey = assets.levels.get("far")!.get("jersey")!;
    const stored = jersey.position.slice();
    expect(applyShapes(jersey, { heavy: 1 }).position).not.toBe(jersey.position);
    expect(jersey.position).toEqual(stored);
  });

  it("moves vertices by the blended amount and keeps unit normals", () => {
    const jersey = assets.levels.get("mid")!.get("jersey") as PartGeometry;
    const { position, normal } = applyShapes(jersey, { heavy: 0.5 });
    const offsets = jersey.shapes.get("heavy")!;
    const frame =
      ballplayerOffsets(jersey)[3] * frameOf({ heavy: 0.5 }) +
      waistOffsets(jersey)[3] * waistOf({ heavy: 0.5 }) +
      girthOffsets(jersey)[3] * girthOf({ heavy: 0.5 }) +
      bellyOffsets(jersey)[3] * 0.5;
    expect(position[3]).toBeCloseTo(jersey.position[3] + offsets[3] * 0.5 + frame, 5);
    expect(position).not.toEqual(jersey.position);
    for (let i = 0; i < normal.length; i += 3) {
      expect(Math.hypot(normal[i], normal[i + 1], normal[i + 2])).toBeCloseTo(1, 3);
    }
  });
});

describe("levels of detail", () => {
  it("spends about 13k, 5k and 2k triangles", () => {
    const near = triangles(visible(library, player, 1).meshes);
    const mid = triangles(visible(library, player, 25).meshes);
    const far = triangles(visible(library, player, 90).meshes);
    expect(near).toBeGreaterThan(8000);
    expect(near).toBeLessThan(14000);
    expect(mid).toBeLessThan(5000);
    expect(far).toBeLessThan(1700);
    // His helmet and mask, with its bars, pads and harness, take 2,860 of them.
    expect(triangles(visible(library, catcher, 1).meshes)).toBeLessThan(18600);
    expect(triangles(visible(library, catcher, 90).meshes)).toBeLessThan(2650);
  });
});

describe("character", () => {
  const boneAt = (root: { getObjectByName(name: string): unknown }, name: string) =>
    root.getObjectByName(name) as Bone;

  it("draws with two meshes at a time and swaps them by distance", () => {
    const { character, meshes } = visible(library, player, 1);
    expect(meshes).toHaveLength(2);
    character.setDistance(90);
    expect(meshes.every((m) => !m.visible)).toBe(true);
    character.setDistance(1);
    expect(meshes.every((m) => m.visible)).toBe(true);
  });

  it("applies a pose to the contract's bones", () => {
    const character = library.create(player);
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4);
    character.applyPose(pose({ head: turn }));
    expect(boneAt(character.object, "head").quaternion.angleTo(turn)).toBeCloseTo(0, 5);
  });

  it("is still drawn after sliding metres away from its origin", () => {
    const character = library.create(player);
    character.applyPose({ ...pose(), pelvisPosition: [0, 0.2, 3.6] });
    character.object.traverse((o) => {
      const sphere = (o as SkinnedMesh).boundingSphere;
      if (sphere) expect(sphere.containsPoint(new Vector3(0, 0.3, 4.4))).toBe(true);
    });
    character.dispose();
  });

  it.each([
    ["a cap", player],
    ["a helmet", { ...player, head: "helmet" as const }],
    ["a mask", catcher],
  ])("settles the head and %s together, at every distance", (_, spec) => {
    for (const metres of [1, 25, 90]) {
      const { character, meshes } = visible(library, spec, metres);
      for (const { geometry } of meshes) {
        const { position, rest: before } = geometry.attributes;
        let [off, count] = [0, 0];
        for (let i = 0; i < position.count; i++) {
          if (before.getY(i) < 1.62) continue;
          const at = new Float32Array([before.getX(i), before.getY(i), before.getZ(i)]);
          off += position.getY(i) - settleHead(at)[1];
          count++;
        }
        expect(count).toBeGreaterThan(0);
        expect(Math.abs(off / count), `${metres} m`).toBeLessThan(0.005);
      }
      character.dispose();
    }
  });

  it("moves the face up close, and only there", () => {
    const { character, meshes } = visible(library, player);
    const face = meshes.find((m) => m.geometry.morphAttributes.position)!;
    expect(face.geometry.morphAttributes.position).toHaveLength(EXPRESSIONS.length);
    character.applyPose(pose());
    const { position } = character.object;
    const shout = { mood: "shouting", intensity: 1, time: 1 } as const;
    character.setFace!({ ...shout, lookAt: [position.x + 3, 1.7, position.z + 3] });
    const value = (name: (typeof EXPRESSIONS)[number]) =>
      face.morphTargetInfluences![EXPRESSIONS.indexOf(name)];
    expect(value("smile")).toBeGreaterThan(0.8);
    expect(value("look_left")).toBeGreaterThan(0.8);
    character.dispose();

    const distant = visible(library, player, 20);
    for (const mesh of distant.meshes) expect(mesh.geometry.morphAttributes.position).toBeFalsy();
    expect(() => distant.character.setFace!({ ...shout, lookAt: null })).not.toThrow();
    distant.character.dispose();
  });

  it("points the bat where the pose says, whatever the hand is doing", () => {
    const character = library.create({ ...player, head: "helmet" });
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1.1);
    character.applyPose(pose({ lowerarm_l: turn, spine_02: turn }));
    const direction = new Vector3(0.3, 0.8, -0.5).normalize();
    character.setBat([direction.x, direction.y, direction.z]);
    character.object.updateMatrixWorld(true);
    const bat = boneAt(character.object, "hand_l").children.find((c) => "isMesh" in c)!;
    const aim = new Vector3(0, 1, 0).applyQuaternion(bat.getWorldQuaternion(new Quaternion()));
    expect(aim.distanceTo(direction)).toBeLessThan(1e-4);
    character.setBat(null);
    expect(bat.visible).toBe(false);
  });

  it.each([173, 183, 198])("keeps the drill bat full size on a %i cm player", (cm) => {
    const height = cm / 183;
    const physique = { height, heavy: 0, lean: 0, power: 0 };
    const character = library.create({ ...player, physique });
    const root = character.object;
    const direction = new Vector3(0.3, 0.8, -0.5).normalize();
    const axis: Vec3 = [direction.x, direction.y, direction.z];
    try {
      character.applyPose(pose());
      root.position.set(2, 0, -3);
      root.rotation.y = 0.6;
      const along = direction.clone().applyQuaternion(root.quaternion);
      for (const hand of ["l", "r"] as const) {
        const wrist = boneAt(root, `hand_${hand}`);
        const measure = (knob: number, end: number, radius: number) => {
          root.updateMatrixWorld(true);
          const bat = wrist.children.find((child): child is Mesh => "isMesh" in child);
          if (!bat?.visible) throw Error(`Missing bat in hand ${hand}`);
          // Anchor the measurement to the hand independently of the bat's own transform.
          const grip = gripOffset(hand).applyMatrix4(wrist.matrixWorld);
          const vertices = bat.geometry.getAttribute("position");
          const point = new Vector3();
          let low = Infinity;
          let high = -Infinity;
          let thickest = 0;
          for (let i = 0; i < vertices.count; i++) {
            point.fromBufferAttribute(vertices, i).applyMatrix4(bat.matrixWorld).sub(grip);
            const up = point.dot(along);
            low = Math.min(low, up);
            high = Math.max(high, up);
            thickest = Math.max(thickest, point.addScaledVector(along, -up).length());
          }
          expect(low).toBeCloseTo(knob, 5);
          expect(high).toBeCloseTo(end, 5);
          expect(thickest).toBeCloseTo(radius, 5);
          return bat;
        };
        character.setBat(axis, hand, { time: 0, pace: 0, drill: true });
        const drill = measure(-0.07, 0.79, 0.0329);
        // The next ordinary carry must restore both the length and the grip offset.
        character.setBat(axis, hand, { time: 0.1, pace: 0 });
        expect(measure(-0.075 * height, 0.7755 * height, 0.0329 * height)).toBe(drill);
      }
    } finally {
      character.dispose();
    }
  });

  it("lays a hanging bat against the thigh instead of into it, on any build", () => {
    const sink = (shapes: Partial<Physique>) => {
      const physique = { height: 1, heavy: 0, lean: 0, power: 0, ...shapes };
      const character = library.create({ ...player, physique });
      character.applyPose(pose());
      // Down the side of the leg from a hand on the hip.
      const root = character.object;
      const hand = boneAt(root, "hand_l");
      root.updateMatrixWorld(true);
      const knee = boneAt(root, "calf_l").getWorldPosition(new Vector3());
      const from = hand.getWorldPosition(new Vector3());
      const straight = knee.sub(from).normalize();
      character.setBat([straight.x, straight.y, straight.z], "l");
      root.updateMatrixWorld(true);
      const bat = hand.children.find((c) => "isMesh" in c)!;
      const aim = new Vector3(0, 1, 0).applyQuaternion(bat.getWorldQuaternion(new Quaternion()));
      character.dispose();
      return aim.angleTo(straight);
    };
    for (const build of [{}, { heavy: 0.4, power: 0.6 }, { heavy: 0.8, power: 0.6 }]) {
      expect(sink(build)).toBeGreaterThan(0.05);
      expect(sink(build)).toBeLessThan(0.51);
    }
    // A thicker leg pushes it further, so the leg measured is this hitter's own.
    expect(sink({ heavy: 0.8, power: 0.6 })).toBeGreaterThan(sink({}) + 0.005);
  });

  it("puts the bat in the hand that is asked for, whichever hand the player throws with", () => {
    const character = library.create({ ...player, throws: "R" });
    character.applyPose(pose());
    for (const hand of ["r", "l"] as const) {
      character.setBat([0, 1, 0], hand);
      const held = boneAt(character.object, `hand_${hand}`).children.some((c) => "isMesh" in c);
      expect(held).toBe(true);
    }
    character.dispose();
  });

  it("frees its geometry once and leaves the scene", () => {
    const { character, meshes } = visible(library, player);
    const freed = vi.fn();
    meshes.forEach((m) => m.geometry.addEventListener("dispose", freed));
    character.dispose();
    character.dispose();
    expect(freed).toHaveBeenCalledTimes(2);
  });
});

describe("loading", () => {
  afterEach(serveFiles);

  it("keeps a player's facial hair on a borrowed photographed-beard face", async () => {
    const some = await loadCharacterLibrary({
      quality: "high",
      baseUrl: "/",
      faces: ["sports-male-01"],
    });
    const casting = new Casting();
    const id = Array.from({ length: 100 }, (_, i) => `borrow-${i}`).find((name) =>
      casting.lookOf({ id: name, kind: "player" }).beard.some((amount) => amount > 0),
    )!;
    const look = casting.lookOf({ id, kind: "player" });
    expect(look.face).not.toBe("sports-male-01");
    const { character, meshes } = visible(some, { ...player, id, passing: true });
    const shader = { ...ShaderLib.physical, uniforms: {} as Record<string, { value: unknown }> };
    (meshes[1].material as MeshStandardMaterial).onBeforeCompile(shader as never, null as never);
    expect((shader.uniforms.beard.value as Vector3).toArray()).toEqual(look.beard);
    character.dispose();
    some.dispose();
  });

  it("gives a stand-in hair and a beard, so that theirs are ready before anybody comes in", async () => {
    const some = await loadCharacterLibrary({
      quality: "high",
      baseUrl: "/",
      faces: ["sports-male-02"],
    });
    const keysOf = (id: string, features?: PlayerFeatures) => {
      const { meshes } = visible(some, { ...player, id, passing: true, features });
      return meshes.map(({ material }) =>
        (material as MeshStandardMaterial).customProgramCacheKey(),
      );
    };
    const own = keysOf("nobody");
    // The hair from further away comes first, so the order is another one.
    expect(own.join()).not.toMatch(/-hair|-beard/);
    expect(keysOf("rehearsal:cap", { hair: "buzz", beard: "short" }).sort()).toEqual(
      [...own, "broadcast-character-beard", "broadcast-character-hair"].sort(),
    );
    some.dispose();
  });
});
