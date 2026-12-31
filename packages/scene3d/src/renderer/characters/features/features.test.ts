import {
  BEARD_STYLES,
  drawKit,
  HAIR_STYLES,
  PLAYER_FACES,
  type PlayerFeatures,
  USUAL_HAIR_LENGTH,
} from "@blipit/league";
import RAPIER from "@dimforge/rapier3d-compat";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  type BufferGeometry,
  Color,
  Group,
  type Material,
  Ray,
  type SkinnedMesh,
  Texture,
  TextureLoader,
  Vector3,
} from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { sampleMotion, solvePose } from "../../../motion";
import { REST_SKELETON } from "../../../motion/skeleton";
import { PicturePhysics } from "../../../physics/picturePhysics";
import type { QualityLevel } from "../../types";
import { loadCharacterLibrary } from "..";
import { assemble, liningOf, SHEETS } from "../assemble";
import {
  type CharacterAssets,
  type Level,
  loadCharacterAssets,
  type PartGeometry,
} from "../assets";
import { EXPRESSIONS } from "../expression";
import { settleHead, unsettleHead } from "../head";
import { createIdentity } from "../identity";
import { CharacterRig, ZONES } from "../rig";
import { HAT_GAP, HatLining, remembered, SKULL } from "../tuck";
import { browAt, browsOf } from "./brows";
import { BALD_FACE, needsPaint, paintFace, type Pixels, rgbOf, smoothNormals } from "./facePaint";
import { atOnce } from "./growing";
import { growHair, type HairJob, type HairPiece } from "./hair";
import { PULLS } from "./hairdresser";
import { FALLS, keepOut, wornAt } from "./hairFall";
import { earsOf, isUnder } from "./hairRoots";
import { HAIR_BONES, HairSwing } from "./hairSwing";
import { LENDERS } from "./lentHead";
import { tailOf } from "./longHair";
import { PaintedFaces } from "./paintedFaces";
import { fullnessOf, reshapeHead } from "./reshape";
import { Shirt } from "./shirt";
import { skullRadius, withoutHair } from "./skull";
import { strandsOf } from "./strands";

const FOLDER = path.resolve("public/broadcast/characters");
const LEVELS: readonly Level[] = ["near", "mid", "far"];
const LONG_HAIRED = "male-adult-01";
let assets: CharacterAssets;
let heads: ReadonlyMap<Level, PartGeometry>;
let shirt: Shirt;

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.join(FOLDER, url.split("/broadcast/characters/")[1]));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async () => new Texture());
  assets = await loadCharacterAssets({ quality: "high", baseUrl: "/", faces: [LONG_HAIRED] });
  heads = assets.faces.get(LONG_HAIRED)!.heads;
  shirt = new Shirt(shirtOf({}));
});
afterAll(() => vi.unstubAllGlobals());

const shirtOf = (shapes: Record<string, number>) =>
  assemble(assets.levels.get("near")!, [{ part: "jersey" }, { part: "collar" }], { paints: {} } as never, shapes, true); // prettier-ignore
const worn = (
  features: PlayerFeatures,
  level: Level = "near",
  quality: QualityLevel = "high",
): HairJob => {
  const parts = new Map([...assets.levels.get(level)!, ["head", heads.get(level)!]]);
  const lining = liningOf(parts, [{ part: "cap" }], {})!;
  const hat = { lining, gap: HAT_GAP[level], helmet: false };
  const skin = assemble(parts, [{ part: "head" }], { paints: {} } as never, {}, false, hat);
  return { skin, features, hairColor: 0x332211, level, quality, hat: { ...hat, lining: remembered(lining) }, shirt }; // prettier-ignore
};
const pieces = (job: HairJob): HairPiece[] =>
  Object.values(atOnce(growHair(job))).filter((piece) => piece !== null);
const triangles = (job: HairJob): number =>
  pieces(job).reduce((sum, { geometry }) => sum + geometry.index!.count / 3, 0);
const lowest = (hair: BufferGeometry): number => {
  hair.computeBoundingBox();
  return hair.boundingBox!.min.y;
};

describe("sizes of a face", () => {
  it("leaves the head of whoever chose none exactly as it is", () => {
    for (const level of LEVELS) {
      expect(reshapeHead(heads, level, undefined)).toBe(heads.get(level));
      expect(reshapeHead(heads, level, { beard: "full" })).toBe(heads.get(level));
    }
  });

  it.each([
    "eyeSize",
    "eyeSpacing",
    "noseWidth",
    "noseLength",
    "mouthWidth",
    "lips",
    "jaw",
  ] as const)("moves the skin a little for %s, and stays a face", (name) => {
    const before = heads.get("near")!;
    for (const size of [-1, 1]) {
      const { position } = reshapeHead(heads, "near", { [name]: size });
      let furthest = 0;
      for (let i = 0; i < position.length; i++) {
        expect(Number.isFinite(position[i])).toBe(true);
        furthest = Math.max(furthest, Math.abs(position[i] - before.position[i]));
      }
      expect(furthest).toBeGreaterThan(0.001);
      expect(furthest).toBeLessThan(0.015);
    }
  });
});

describe("a face that follows the weight of the body", () => {
  const widest = (position: Float32Array, [from, to]: readonly [number, number]) => {
    let most = 0;
    for (let i = 0; i < position.length; i += 3)
      if (position[i + 1] > from && position[i + 1] < to && position[i + 2] > 0.045)
        most = Math.max(most, Math.abs(position[i]));
    return most;
  };
  const CHEEKS = [1.625, 1.645] as const;

  it("is as photographed on an ordinary body, and fuller or leaner on others", () => {
    expect(fullnessOf({ heavy: 0, lean: 0, power: 0.12 })).toBe(0);
    expect(fullnessOf({ heavy: 0.8, power: 0.35 })).toBe(1);
    expect(fullnessOf({ lean: 0.9 })).toBeLessThan(-0.9);
    // Muscle is not fat.
    expect(fullnessOf({ power: 0.97 })).toBeLessThan(0.35);
  });

  it("has wider cheeks the heavier he is, at every distance", () => {
    for (const level of LEVELS) {
      const [lean, usual, heavy] = [-1, 0, 1].map((fullness) =>
        widest(reshapeHead(heads, level, undefined, fullness).position, CHEEKS),
      );
      expect(lean, level).toBeLessThan(usual - 0.003);
      expect(heavy, level).toBeGreaterThan(usual + 0.005);
    }
  });

  it("leaves eyes, lips and teeth, the skull and the neck in the collar alone", () => {
    const head = heads.get("near")!;
    const { position } = reshapeHead(heads, "near", undefined, 1);
    for (let i = 0; i < position.length; i += 3) {
      const [x, y, z] = head.position.subarray(i, i + 3);
      const moved = Math.hypot(position[i] - x, position[i + 1] - y, position[i + 2] - z);
      expect(moved).toBeLessThan(0.02);
      const inTheMiddle = Math.abs(x) < 0.02 && y > 1.62;
      if (inTheMiddle || y > 1.71 || y < 1.49) expect(moved).toBeLessThan(0.001);
    }
  });

  it("adds to the sizes somebody chose", () => {
    const wide = (jaw: number, fullness: number) =>
      widest(reshapeHead(heads, "near", { jaw }, fullness).position, CHEEKS);
    expect(wide(1, 1)).toBeGreaterThan(Math.max(wide(1, 0), wide(0, 1)));
  });
});

describe("the controls of a face", () => {
  /** How far apart, wide or thick what a control changes is, in metres. */
  const measure = (name: string, { position, uv, count }: PartGeometry): number => {
    const at = (u: number, v: number): number => {
      let [best, least] = [0, Infinity];
      for (let i = 0; i < count; i++) {
        const off = Math.hypot(uv[i * 2] - u, uv[i * 2 + 1] - v);
        if (off < least) [best, least] = [i, off];
      }
      return best * 3;
    };
    const apart = (a: number, b: number) =>
      Math.hypot(...[0, 1, 2].map((k) => position[a + k] - position[b + k]));
    const across = (x: number, v: number) => apart(at(0.5 - x, v), at(0.5 + x, v));
    switch (name) {
      case "eyeSize":
        return apart(at(0.535, 0.722), at(0.61, 0.722));
      case "eyeSpacing":
        return across(0.072, 0.74);
      case "noseWidth":
        return across(0.033, 0.655);
      case "noseLength":
        return position[at(0.5, 0.65) + 2];
      case "mouthWidth":
        return across(0.05, 0.596);
      case "lips":
        return position[at(0.5, 0.588) + 2];
      default:
        return across(0.13, 0.53);
    }
  };

  it.each(["eyeSize", "eyeSpacing", "noseWidth", "noseLength", "mouthWidth", "lips", "jaw"])(
    "makes more of it with more %s, a step at a time",
    (name) => {
      const sizes = [-1, -0.5, 0, 0.5, 1].map((size) =>
        measure(name, reshapeHead(heads, "near", { [name]: size })),
      );
      for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
    },
  );

  it("always starts from the face itself, however often a slider moves", () => {
    const before = heads.get("near")!.position.slice();
    const once = reshapeHead(heads, "near", { jaw: 0.4, lips: 1 }).position.slice();
    for (let i = 0; i < 20; i++) reshapeHead(heads, "near", { jaw: i / 10 - 1, noseWidth: 1 });
    expect(reshapeHead(heads, "near", { jaw: 0.4, lips: 1 }).position).toEqual(once);
    expect(reshapeHead(heads, "near", { jaw: 0 }).position).toEqual(before);
  });
});

describe("hair", () => {
  it("presses long hair of the photograph down to the skull", () => {
    const head = heads.get("near")!;
    const furthestBack = ({ position, index }: PartGeometry) =>
      Math.min(...Array.from(index, (i) => (position[i * 3 + 1] > 1.66 ? position[i * 3 + 2] : 0)));
    const shaved = withoutHair(head);
    expect(furthestBack(shaved)).toBeGreaterThan(furthestBack(head) + 0.01);
    expect(SKULL[2] - skullRadius(180, 0)).toBeLessThan(furthestBack(shaved) + 0.01);
  });

  it("leaves no hole in anybody's head when their own hair comes off", async () => {
    const { faces } = await loadCharacterAssets({ quality: "high", baseUrl: "/" });
    expect(faces.size).toBeGreaterThanOrEqual(PLAYER_FACES.length);
    const [ray, hit] = [new Ray(), new Vector3()];
    /** Whether somebody who looks at the head from there sees the near side of it. */
    const isClosed = ({ position, index }: PartGeometry, around: number, height: number) => {
      const a = (around * Math.PI) / 180;
      const out = new Vector3(Math.sin(a), 0, Math.cos(a));
      const middle = new Vector3(SKULL[0], height, 0.03);
      ray.set(middle.clone().addScaledVector(out, 0.4), out.clone().negate());
      const corner = (i: number) => new Vector3().fromArray(position, i * 3);
      for (let t = 0; t < index.length; t += 3) {
        const [p, q, r] = [corner(index[t]), corner(index[t + 1]), corner(index[t + 2])];
        const lands = ray.intersectTriangle(p, q, r, true, hit);
        if (lands && hit.sub(middle).dot(out) > 0.01) return true;
      }
      return false;
    };
    const holesIn = (head: PartGeometry): string[] => {
      const holes: string[] = [];
      for (let around = 110; around <= 250; around += 10)
        // Up to the lower edge of a cap. Two of the photographed men end under it.
        for (let height = 1.6; height < 1.73; height += 0.02)
          if (!isClosed(head, around, height)) holes.push(`${around} ${height.toFixed(2)}`);
      return holes;
    };
    for (const [name, face] of faces)
      for (const [level, head] of face.cropped ?? face.heads)
        expect(holesIn(withoutHair(head)), `${name} ${level}`).toEqual([]);
    // The check sees the hole of somebody whose head is nothing but hair.
    const hollow = faces.get("sports-male-03")!.heads.get("near")!;
    expect(holesIn(withoutHair(hollow)).length).toBeGreaterThan(10);
  });

  it("keeps the face of somebody who borrows a cropped head", async () => {
    const [[owner, lender]] = Object.entries(LENDERS);
    const { faces } = await loadCharacterAssets({
      ...{ quality: "high", baseUrl: "/", faces: [owner, lender] },
    });
    const { heads: own, cropped } = faces.get(owner)!;
    /** The furthest that the profile of the face, from brow to chin, is from the owner's. */
    const off = (head: PartGeometry) => {
      const profile = ({ position, count }: PartGeometry, y: number) => {
        let ahead = 0;
        for (let i = 0; i < count; i++)
          if (Math.abs(position[i * 3]) < 0.012 && Math.abs(position[i * 3 + 1] - y) < 0.004)
            ahead = Math.max(ahead, position[i * 3 + 2]);
        return ahead;
      };
      const heights = Array.from({ length: 14 }, (_, i) => 1.62 + i * 0.01);
      const near = own.get("near")!;
      return heights.reduce((sum, y) => sum + Math.abs(profile(head, y) - profile(near, y)), 0);
    };
    expect(off(cropped!.get("near")!)).toBeLessThan(
      0.5 * off(faces.get(lender)!.heads.get("near")!),
    );
    expect(faces.get(lender)!.cropped).toBeUndefined();
  });

  it("grows for every style at every distance, with fewer corners further away", () => {
    const grown = [
      ...HAIR_STYLES.filter((hair) => hair !== "shaved").map((hair) => ({ hair, hairLength: 1 })),
      ...BEARD_STYLES.filter((beard) => beard !== "shaved" && beard !== "stubble").map((beard) => ({
        beard,
      })),
      { hair: "straight", hairLength: 1, beard: "long" },
      { hair: "curly", hairLength: 1, beard: "full" },
    ] as const;
    for (const features of grown) {
      const counts = LEVELS.map((level) => triangles(worn(features, level)));
      expect(counts[1], JSON.stringify(features)).toBeLessThan(counts[0]);
      expect(counts[2], JSON.stringify(features)).toBeLessThan(counts[1]);
      expect(counts[0], JSON.stringify(features)).toBeLessThan(48_000);
      expect(counts[1], JSON.stringify(features)).toBeLessThan(8_000);
      expect(counts[2], JSON.stringify(features)).toBeLessThan(700);
      // Phones get far fewer hairs, which are wider.
      expect(triangles(worn(features, "near", "low"))).toBeLessThan(counts[0] * 0.7);
    }
  });

  it("gives every corner a place, a direction and bones that add up", () => {
    for (const features of [{ hair: "curly", beard: "long" }, { hair: "ponytail" }] as const)
      for (const { geometry, chains } of pieces(worn({ ...features, hairLength: 1 }))) {
        const { position, along, skinIndex, skinWeight } = geometry.attributes;
        const bones = 3 + (chains?.chains ?? []).reduce((sum, c) => sum + c.links.length - 1, 0);
        for (let i = 0; i < position.count; i++) {
          expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(
            true,
          );
          expect(Math.hypot(along.getX(i), along.getY(i), along.getZ(i))).toBeCloseTo(1, 1);
          let sum = 0;
          for (let k = 0; k < 4; k++) {
            sum += skinWeight.getComponent(i, k);
            if (skinIndex.getComponent(i, k) >= bones) throw new Error("no such bone");
          }
          expect(sum).toBeCloseTo(1, 5);
        }
      }
  });

  it("swings only what is long, and holds it on the head at the top", () => {
    const swings = (features: PlayerFeatures) =>
      pieces(worn(features)).map(({ chains }) => !!chains);
    expect(swings({ hair: "buzz", beard: "full" })).toEqual([false, false]);
    expect(swings({ hair: "straight", hairLength: 1, beard: "long" })).toEqual([true, true]);
    const [{ geometry }] = pieces(worn({ hair: "straight", hairLength: 1 }));
    const { position, skinIndex, skinWeight } = geometry.attributes;
    let lowest = Infinity;
    for (let i = 0; i < position.count; i++) {
      const swung = [0, 1, 2, 3].reduce((sum, k) => sum + (skinIndex.getComponent(i, k) > 2 ? skinWeight.getComponent(i, k) : 0), 0); // prettier-ignore
      // Under the hat, hair sits a little lower than where it was planned.
      if (position.getY(i) > FALLS + 0.02) expect(swung).toBeLessThan(0.2);
      lowest = Math.min(lowest, position.getY(i));
      // Below the hairs that grow on the neck itself.
      if (position.getY(i) < FALLS - 0.14) expect(swung).toBeGreaterThan(0.5);
    }
    expect(lowest).toBeLessThan(FALLS - 0.1);
  });

  it.each(["stand", "field_ready", "bat_stance", "catcher_crouch"] as const)(
    "lies on top of the shirt in %s",
    (motion) => {
      const rig = new CharacterRig();
      const person = new Group().add(rig.root);
      const back = new Shirt(shirtOf({}), rig.skeleton);
      rig.apply(solvePose(sampleMotion(motion, 0.5, { side: "R", style: 0.5 }), REST_SKELETON));
      for (const hair of ["straight", "dreadlocks", "ponytail"] as const) {
        const { chains } = atOnce(growHair(worn({ hair, hairLength: 1 }, "mid"))).hair!;
        const swing = new HairSwing(chains, rig.skeleton, person, back);
        const tips = () => {
          const tip = swing.skeleton.bones.at(-1)!;
          tip.updateWorldMatrix(true, false);
          return new Vector3().setFromMatrixPosition(tip.matrixWorld);
        };
        let before = tips();
        for (let time = 0; time < 1.5; time += 1 / 60) {
          swing.update({ time, pace: 0 });
          // It comes to rest there, and doesn't tremble.
          if (time > 1.2) expect(tips().distanceTo(before)).toBeLessThan(0.0005);
          before = tips();
        }
        for (const link of swing.skeleton.bones.slice(HAIR_BONES.length)) {
          link.updateWorldMatrix(true, false);
          const at = new Vector3().setFromMatrixPosition(link.matrixWorld);
          const off = at.clone();
          back.push(off, 0, new Vector3());
          expect(off.distanceTo(at)).toBeLessThan(0.001);
        }
      }
    },
  );

  it.each(["bat_stance", "catcher_crouch", "slide_head"] as const)(
    "stays out of the shirt by physics in %s, far from the middle of the park",
    async (motion) => {
      await RAPIER.init();
      const physics = new PicturePhysics(Infinity);
      physics.use(RAPIER);
      const rig = new CharacterRig();
      const person = new Group().add(rig.root);
      const back = new Shirt(shirtOf({}), rig.skeleton);
      person.position.set(28, 0, -90);
      for (const hair of ["straight", "dreadlocks", "ponytail"] as const) {
        const { chains } = atOnce(growHair(worn({ hair, hairLength: 1 }, "mid"))).hair!;
        const swing = new HairSwing(chains, rig.skeleton, person, back, physics);
        for (let time = 0; time < 1.5; time += 1 / 60) {
          person.position.z += Math.max(0, 0.6 - time) / 6;
          rig.apply(solvePose(sampleMotion(motion, time, { side: "R", style: 0.5 }), REST_SKELETON)); // prettier-ignore
          swing.update({ time, pace: 0 });
          physics.move(time);
        }
        expect(physics.ready).toBe(true);
        for (const link of swing.skeleton.bones.slice(HAIR_BONES.length)) {
          link.updateWorldMatrix(true, false);
          const at = new Vector3().setFromMatrixPosition(link.matrixWorld);
          const off = at.clone();
          back.push(off, 0, new Vector3());
          // Not deeper than hair is thick.
          expect(off.distanceTo(at)).toBeLessThan(0.01);
        }
        swing.dispose();
      }
      physics.dispose();
    },
  );

  it("comes back from around the neck after a turn there and back", async () => {
    await RAPIER.init();
    for (const hair of ["straight", "dreadlocks", "ponytail"] as const) {
      const physics = new PicturePhysics(Infinity);
      physics.use(RAPIER);
      const rig = new CharacterRig();
      const person = new Group().add(rig.root);
      const back = new Shirt(shirtOf({}), rig.skeleton);
      const { chains } = atOnce(growHair(worn({ hair, hairLength: 1 }, "mid"))).hair!;
      const swing = new HairSwing(chains, rig.skeleton, person, back, physics);
      rig.apply(solvePose(sampleMotion("stand", 0, { side: "R", style: 0.5 }), REST_SKELETON));
      const ends = () => {
        person.updateMatrixWorld(true);
        return swing.skeleton.bones
          .slice(HAIR_BONES.length)
          .map((bone) => new Vector3().setFromMatrixPosition(bone.matrixWorld));
      };
      let before: Vector3[] = [];
      for (let i = 0; i < 360; i++) {
        // The first pictures are for settling.
        const turned =
          Math.min(1, Math.max(0, i - 10) / 24) - Math.min(1, Math.max(0, i - 82) / 21);
        person.rotation.y = Math.PI * turned;
        swing.update({ time: i / 60, pace: 0 });
        physics.move(i / 60);
        if (i === 9) before = ends();
      }
      ends().forEach((at, k) => expect(at.distanceTo(before[k])).toBeLessThan(0.02));
      physics.dispose();
    }
  });

  it("flies out in a twirl, stays out of head and shirt, and settles after the stop", async () => {
    await RAPIER.init();
    for (const hair of ["straight", "dreadlocks", "ponytail"] as const) {
      const physics = new PicturePhysics(Infinity);
      physics.use(RAPIER);
      const rig = new CharacterRig();
      const person = new Group().add(rig.root);
      const back = new Shirt(shirtOf({}), rig.skeleton);
      const { chains } = atOnce(growHair(worn({ hair, hairLength: 1 }, "mid"))).hair!;
      const swing = new HairSwing(chains, rig.skeleton, person, back, physics);
      rig.apply(solvePose(sampleMotion("stand", 0, { side: "R", style: 0.5 }), REST_SKELETON));
      const bones = swing.skeleton.bones.slice(HAIR_BONES.length);
      const head = rig.skeleton.getBoneByName("head")!;
      const inverse = rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(head)];
      const tip = () => new Vector3().setFromMatrixPosition(bones.at(-1)!.matrixWorld);
      let [hung, highest, furthest] = [tip(), -Infinity, 0];
      for (let i = 0; i < 420; i++) {
        // Three turns in 1.8 seconds, and then a stop from one picture to the next.
        person.rotation.y = Math.min(1, Math.max(0, i - 30) / 108) * 6 * Math.PI;
        person.updateMatrixWorld(true);
        swing.update({ time: i / 60, pace: 0 });
        physics.move(i / 60);
        person.updateMatrixWorld(true);
        if (i === 29) hung = tip();
        if (i < 30) continue;
        highest = Math.max(highest, tip().y);
        furthest = Math.max(furthest, Math.hypot(tip().x, tip().z));
        const toRest = head.matrixWorld.clone().multiply(inverse).invert();
        for (const bone of bones) {
          const at = new Vector3().setFromMatrixPosition(bone.matrixWorld);
          const off = at.clone();
          back.push(off, 0, new Vector3());
          // It may sink in for a moment as it whips round, but not lie there.
          expect(off.distanceTo(at)).toBeLessThan(i < 300 ? 0.03 : 0.01);
          const { x, y, z } = at.applyMatrix4(toRest);
          const out: [number, number, number] = [x, y, z];
          keepOut(out);
          // Below the chin there is room all around the neck.
          if (y > 1.64) expect(Math.hypot(out[0] - x, out[2] - z)).toBeLessThan(0.01);
        }
      }
      expect(highest).toBeGreaterThan(hung.y + 0.05);
      expect(furthest).toBeGreaterThan(Math.hypot(hung.x, hung.z) + 0.03);
      expect(tip().distanceTo(hung)).toBeLessThan(0.03);
      physics.dispose();
    }
  });

  it("is felt in one place, wherever its wearer stands", () => {
    const rig = new CharacterRig();
    const person = new Group().add(rig.root);
    const back = new Shirt(shirtOf({}), rig.skeleton);
    const which = back.within(0.4, [new Vector3(0, 1.6, -0.1)], 0.05);
    const [near, far] = [0, 100].map((x) => {
      person.position.x = x;
      person.updateMatrixWorld(true);
      back.pose();
      const places = new Float64Array(which.length * 6);
      back.placesOf(which, places);
      return places;
    });
    expect(which.length).toBeGreaterThan(10);
    near.forEach((value, i) => expect(far[i]).toBeCloseTo(value + (i % 6 ? 0 : 100), 3));
  });

  it("lies on the shirt in the same way wherever its wearer stands", () => {
    const rig = new CharacterRig();
    const person = new Group().add(rig.root);
    const back = new Shirt(shirtOf({}), rig.skeleton);
    const still = new Vector3();
    const [near, far] = [0, 100].map((x) => {
      person.position.x = x;
      person.updateMatrixWorld(true);
      back.pose();
      return [-0.08, -0.04, 0, 0.04, 0.08].flatMap((aside) =>
        [1.42, 1.46, 1.5].map((up) => {
          const start = person.localToWorld(new Vector3(aside, up, -0.09));
          const place = start.clone();
          back.push(place, 0.01, still);
          return place.sub(start);
        }),
      );
    });
    expect(near.filter((moved) => moved.length() > 0.001).length).toBeGreaterThan(5);
    near.forEach((moved, i) => expect(far[i].distanceTo(moved)).toBeLessThan(0.0001));
  });

  it.each(["cap", "helmet", "catcher_helmet", "hockey_shell"])(
    "comes out from under a %s, not through it",
    (hat) => {
      const parts = assets.levels.get("near")!;
      const lining = liningOf(parts, [{ part: hat }], {})!;
      const { position: shape, index, zone } = parts.get(hat)!;
      // Hair may lie against the thickness of the shell, right at its edge, where nobody sees it.
      const outside = new HatLining(
        shape,
        index.filter((_, i) => /^(cap|helmet)$/.test(ZONES[zone[index[i - (i % 3)]]])),
      );
      const shell = settleHead(shape);
      let rim = Infinity;
      for (let i = 0; i < shell.length; i += 3) {
        // Behind that is the bill, and hair comes out below it.
        const [x, y, z] = [shell[i], shell[i + 1], shell[i + 2]];
        if (Math.abs(x) < 0.03 && z < -0.04 && z > -0.1) rim = Math.min(rim, y);
      }
      const job = worn({ hair: "ponytail", hairLength: 1 });
      const [{ geometry }] = pieces({ ...job, hat: { lining, gap: HAT_GAP.near } });
      const { position } = geometry.attributes;
      let through = 0;
      expect(rim).toBeLessThan(1.72);
      for (let i = 0; i < position.count; i++) {
        const at = [position.getX(i), position.getY(i), position.getZ(i)] as const;
        const [x, y, z] = unsettleHead(new Float32Array(at)).map((value, k) => value - SKULL[k]);
        if (at[1] > rim + 0.005 && Math.hypot(x, y, z) > outside.reach(x, y, z) + 0.005) through++;
      }
      expect(through).toBe(0);
      // It is tied at the back of his head, not in the air behind it.
      const under = { lining, gap: HAT_GAP.near };
      const tied = tailOf({ ...job, hat: under }).path(0);
      expect(isUnder(tied, under)).toBe(false);
      expect(tied[2]).toBeGreaterThan(wornAt(180, tied[1], 0.005)[2]);
    },
  );

  it.each(
    ["cap", "helmet", "catcher_helmet", "hockey_shell"].flatMap((part) =>
      (["near", "mid"] as const).map((level) => [part, level] as const),
    ),
  )("hangs from under the edge of a %s and swings below it, seen from %s", (part, level) => {
    const parts = assets.levels.get(level)!;
    const hat = { lining: remembered(liningOf(parts, [{ part }], {})!), gap: HAT_GAP[level] };
    const { position: shape, index, zone } = parts.get(part)!;
    // Straps and pads are no edge.
    const shell = index.filter((_, i) => /^(cap|helmet)$/.test(ZONES[zone[index[i - (i % 3)]]]));
    const outside = new HatLining(shape, shell);
    const edge = new Float32Array(72).fill(Infinity);
    const at = (x: number, z: number) => Math.floor((Math.atan2(x, z) / Math.PI + 1) * 35.99);
    for (let i = 0; i < shell.length; i++) {
      const next = i % 3 === 2 ? i - 2 : i + 1;
      for (let step = 0; step <= 10; step++) {
        const [x, y, z] = [0, 1, 2].map((k) => {
          const [a, b] = [shape[shell[i] * 3 + k], shape[shell[next] * 3 + k]];
          return a + ((b - a) * step) / 10;
        });
        // Hair hangs below a bill, which the classic mask's helmet has behind.
        if (Math.hypot(x, z - SKULL[2]) > 0.13) continue;
        const slot = at(x, z - SKULL[2]);
        edge[slot] = Math.min(edge[slot], y);
      }
    }
    for (const hair of ["straight", "curly", "dreadlocks", "ponytail"] as const) {
      const [{ geometry }] = pieces({ ...worn({ hair, hairLength: 0.6 }), level, hat });
      const { position, skinIndex, skinWeight } = geometry.attributes;
      const places = unsettleHead(position.array.slice() as Float32Array);
      let [swings, inside, through] = [0, 0, 0];
      for (let i = 0; i < position.count; i++) {
        let share = 0;
        for (let k = 0; k < 4; k++)
          if (skinIndex.getComponent(i, k) >= HAIR_BONES.length)
            share += skinWeight.getComponent(i, k);
        if (share < 0.15) continue;
        swings++;
        const [x, y, z] = places.subarray(i * 3, i * 3 + 3);
        if (y > edge[at(x, z - SKULL[2])] + 0.01) inside++;
      }
      expect(swings, hair).toBeGreaterThan(100);
      expect(inside / swings, hair).toBeLessThan(0.01);
      // A long straight piece can cut through the shell between two ends that don't.
      const drawn = geometry.index!.array;
      for (let i = 0; i < drawn.length; i++) {
        const next = i % 3 === 2 ? i - 2 : i + 1;
        for (const share of [0, 0.25, 0.5, 0.75]) {
          const [x, y, z] = [0, 1, 2].map((k) => {
            const [a, b] = [places[drawn[i] * 3 + k], places[drawn[next] * 3 + k]];
            return a + (b - a) * share - SKULL[k];
          });
          if (y + SKULL[1] < edge[at(x, z)] + 0.006) continue;
          if (Math.hypot(x, y, z) > outside.reach(x, y, z) + 0.004) through++;
        }
      }
      // The knot of a ponytail lies right behind the edge.
      expect(through / drawn.length, hair).toBeLessThan(hair === "ponytail" ? 0.01 : 0.0005);
    }
  });

  it("needs nothing extra for what is shaved or only painted", () => {
    for (const features of [
      {},
      { hair: "shaved" },
      { beard: "shaved" },
      { beard: "stubble" },
      { jaw: 1 },
    ] as const)
      expect(pieces(worn(features))).toEqual([]);
  });

  it("hangs lower the longer it is, and stays under the cap", () => {
    for (const hair of ["straight", "curly", "dreadlocks", "ponytail"] as const) {
      const [short, long] = [0.2, 1].map(
        (hairLength) => pieces(worn({ hair, hairLength }))[0].geometry,
      );
      expect(lowest(long)).toBeLessThan(lowest(short) - 0.05);
      expect(lowest(long)).toBeGreaterThan(1.42);
      long.computeBoundingBox();
      expect(long.boundingBox!.max.y).toBeLessThan(1.87);
    }
  });

  it("is cut around the ears", () => {
    for (const hair of ["straight", "curly", "ponytail", "buzz"] as const) {
      const job = worn({ hair, hairLength: 0.1 });
      const { y, z } = earsOf(job.skin);
      const { position } = Object.values(atOnce(growHair(job)))[0]!.geometry.attributes;
      let across = 0;
      for (let i = 0; i < position.count; i++) {
        // An ear leans, so hair grows in the corners of the box around it.
        const inside = 0.012;
        const [up, ahead] = [position.getY(i), position.getZ(i)];
        if (up > y[0] && up < y[1] - inside && ahead > z[0] + inside && ahead < z[1] - inside)
          across++;
      }
      expect(across / position.count, hair).toBeLessThan(0.002);
    }
  });

  it("draws every style without a length as long as the editor says it is", () => {
    for (const hair of HAIR_STYLES) {
      const [unsaid, said] = [undefined, USUAL_HAIR_LENGTH].map(
        (hairLength) => pieces(worn({ hair, hairLength })).at(0)?.geometry,
      );
      expect(unsaid?.attributes.position.array, hair).toEqual(said?.attributes.position.array);
    }
  });

  it("draws the same hairs every time, without a download", () => {
    const tile = strandsOf("curly");
    expect(tile.some((height) => height > 0.9)).toBe(true);
    expect(tile.every((height) => height >= 0 && height <= 1)).toBe(true);
    expect(strandsOf("curly")).toBe(tile);
  });

  it("keeps the skin on its own sheet, for the hair to find", () => {
    expect(SHEETS.skin.head).toBe(0);
  });
});

describe("a bald man's photograph that doesn't arrive", () => {
  it("keeps nobody else away", async () => {
    const load = vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(async (url) => {
      if (url.includes(BALD_FACE)) throw new Error("offline");
      return new Texture();
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const loaded = await loadCharacterAssets({
      quality: "high",
      baseUrl: "/",
      faces: [LONG_HAIRED],
    });
    expect([...loaded.faces.keys()]).toEqual([LONG_HAIRED]);
    expect(loaded.textures.baldSkin.image).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    load.mockImplementation(async () => new Texture());
  });
});

describe("single hairs beside the ear", () => {
  it("take the color of the head, and get few on a shaved one", () => {
    const features: PlayerFeatures = { beard: "short", beardColor: "#ffffff" };
    const beardOf = (sideburn?: HairJob["sideburn"]) => {
      const [{ geometry }] = pieces({ ...worn(features), sideburn });
      const array = [...(geometry.getAttribute("tone").array as Uint8Array)];
      return { corners: array.length, light: array.reduce((sum, one) => sum + one, 0) };
    };
    const white = beardOf();
    const dark = beardOf({ color: new Color(0, 0, 0), bare: 0 });
    expect(dark.corners).toBe(white.corners);
    expect(dark.light).toBeLessThan(0.97 * white.light);
    expect(beardOf({ color: new Color(0, 0, 0), bare: 1 }).corners).toBeLessThan(white.corners);
  });
});

describe("the painted picture of a face", () => {
  const SIZE = 128;
  const SKIN = [200, 150, 120];
  const photo = (): Pixels => {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) data.set([...SKIN, 255], i * 4);
    return { size: SIZE, data };
  };
  const at = ({ data }: Pixels, u: number, v: number) => {
    const i = (Math.floor((1 - v) * SIZE) * SIZE + Math.floor(u * SIZE)) * 4;
    return [...data.subarray(i, i + 3)];
  };
  const paint = (features: PlayerFeatures) =>
    paintFace(photo(), { features, bearded: false, hairColor: "#20140c", tint: 1 });

  it("is needed for hair and colors, and not for sizes", () => {
    expect(needsPaint({ jaw: 1, noseWidth: -1, lips: 0.5, hairLength: 1 })).toBe(false);
    for (const one of [
      { beard: "shaved" },
      { hair: "buzz" },
      { eyeColor: "#4d7a3a" },
      { brows: 1 },
    ] as const)
      expect(needsPaint(one)).toBe(true);
  });

  it("darkens the chin for a beard and leaves the forehead and the photograph alone", () => {
    const original = photo();
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const full = paintFace(original, { ...job, features: { beard: "full" } });
    expect(at(full, 0.5, 0.52)[0]).toBeLessThan(120);
    expect(at(full, 0.5, 0.8)).toEqual(SKIN);
    expect(original.data).toEqual(photo().data);
  });

  it("colors what is hair, and not the dark skin or the shadows beside it", () => {
    const [brown, shadow, hair] = [[92, 58, 44], [66, 41, 31], [22, 17, 16]]; // prettier-ignore
    const dark = photo();
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const [away, v] = [Math.abs((x + 0.5) / SIZE - 0.5), 1 - (y + 0.5) / SIZE];
        const isHair = v > 0.8 || (away > 0.2 && v > 0.62);
        const color = isHair ? hair : away > 0.3 && v < 0.57 ? shadow : brown;
        dark.data.set(color, (y * SIZE + x) * 4);
      }
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const red = paintFace(dark, { ...job, features: { hairColor: "#c03010" } });
    const redness = ([r, , b]: number[]) => r - b;
    expect(redness(at(red, 0.9, 0.75))).toBeGreaterThan(70);
    for (const v of [0.45, 0.5, 0.55]) expect(redness(at(red, 0.9, v))).toBeLessThan(55);
    expect(at(red, 0.5, 0.7)).toEqual(brown);
  });

  it("paints skin over a collar on the photograph of the neck", () => {
    const collared = photo();
    for (let y = Math.ceil(SIZE * 0.48); y < SIZE; y++)
      for (let x = 0; x < SIZE; x++)
        if (Math.abs(x / SIZE - 0.5) > 0.3) collared.data.set([20, 30, 60], (y * SIZE + x) * 4);
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const dyed = paintFace(collared, { ...job, features: { hairColor: "#b98f52" } });
    for (const u of [0.02, 0.1, 0.9]) expect(at(dyed, u, 0.51)[0]).toBeGreaterThan(170);
  });

  it("dyes a brow as softly as it was photographed, not up to an edge", () => {
    const line = browsOf(BALD_FACE)!;
    const [[middle, half]] = [browAt(line[1], 0.06, [0, 0])];
    const browed = photo();
    // Dark in the middle and thinner toward both sides.
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const away = Math.abs(1 - (y + 0.5) / SIZE - middle) / (1.4 * half);
        if (Math.abs(Math.abs((x + 0.5) / SIZE - 0.5) - 0.06) > 0.05 || away > 1) continue;
        browed.data.set(
          SKIN.map((c) => c * (1 - 0.7 * (1 - away))),
          (y * SIZE + x) * 4,
        );
      }
    const job = { bearded: false, hairColor: "#20140c", tint: 1, brows: line };
    const dyed = paintFace(browed, { ...job, features: { browColor: "#c02010" } });
    const redness = (v: number) => {
      const [r, , b] = at(dyed, 0.56, v);
      return r / Math.max(1, b);
    };
    expect(redness(middle)).toBeGreaterThan(redness(middle + half) * 1.15);
    expect(redness(middle + 3 * half)).toBeLessThan(SKIN[0] / SKIN[2] + 0.05);
  });

  it("leaves the front of the neck alone, where one man has his long locks", () => {
    const job = { bearded: false, hairColor: "#20140c", tint: 1 };
    const without = photo();
    for (let y = Math.floor(SIZE * 0.7); y < SIZE; y++)
      for (let x = Math.floor(SIZE * 0.75); x < SIZE; x++)
        without.data.set([0, 0, 0], (y * SIZE + x) * 4);
    const features = { hairColor: "#c03010" };
    expect(at(paintFace(without, { ...job, features }), 0.5, 0.3)).toEqual(SKIN);
    expect(at(paintFace(photo(), { ...job, features }), 0.5, 0.3)).not.toEqual(SKIN);
  });

  it("gives the beard its own color, or that of the hair", () => {
    const red = ([r, , b]: number[]) => r - b;
    const own = at(
      paint({ beard: "full", hairColor: "#17120f", beardColor: "#a03010" }),
      0.5,
      0.52,
    );
    const same = at(paint({ beard: "full", hairColor: "#17120f" }), 0.5, 0.52);
    expect(red(own)).toBeGreaterThan(red(same) + 20);
  });

  it("colors only the iris", () => {
    const green = paint({ eyeColor: "#207020" });
    const [r, g] = at(green, 0.263 + 0.011, 0.068);
    expect(g).toBeGreaterThan(r);
    expect(at(green, 0.35, 0.068)).toEqual(SKIN);
  });

  it("flattens the bumps of hair that was shaved off", () => {
    const flat = smoothNormals(photo(), {
      features: { hair: "shaved" },
      bearded: false,
      hairColor: "#000000",
      tint: 1,
    });
    expect(at(flat, 0.5, 0.95)).toEqual([128, 128, 255]);
    expect(at(flat, 0.5, 0.7)).toEqual(SKIN);
  });

  it("reads colors as they are written", () => {
    expect(rgbOf("#0a10ff")).toEqual([10, 16, 255]);
  });
});

describe("somebody with chosen features", () => {
  const look = (features?: PlayerFeatures) => ({
    face: LONG_HAIRED,
    tint: 1,
    beard: { goatee: 0, full: 0, scruff: 0 },
    height: 185,
    bulk: 0,
    softness: 0,
    ...drawKit("ann"),
    ...(features && { features }),
  });

  it("wears hair as one more mesh, but not in a view through their own eyes", async () => {
    const library = await loadCharacterLibrary({
      quality: "high",
      baseUrl: "/",
      faces: [LONG_HAIRED],
    });
    const shown = async (id: string, features?: PlayerFeatures) => {
      await library.welcome([{ id, look: look(features) }]);
      const person = library.create({
        id,
        kind: "player",
        look: { primary: "#14305e", secondary: "#c8102e", home: true, abbreviation: "HAW" },
        jerseyName: "Rivera",
        jerseyNumber: "27",
        head: "cap",
        glove: "none",
        throws: "R",
        catcherGear: false,
      });
      person.setDistance(2);
      library.tend!(Infinity);
      const count = () =>
        person.object.children.filter((o) => (o as SkinnedMesh).isSkinnedMesh && o.visible).length;
      return { person, count };
    };
    expect((await shown("t:plain")).count()).toBe(2);
    expect((await shown("t:sizes", { jaw: 1 })).count()).toBe(2);

    const { person, count } = await shown("t:long", {
      hair: "straight",
      hairLength: 1,
      beard: "full",
    });
    // The hair and the beard, which goes along with the face.
    expect(count()).toBe(4);
    person.setFace!({ time: 1, intensity: 1, mood: "shouting", lookAt: null });
    const [, skin, beard] = person.object.children.filter(
      (o) => (o as SkinnedMesh).isSkinnedMesh && o.visible,
    ) as SkinnedMesh[];
    const shader = { vertexShader: "#include <begin_vertex>", fragmentShader: "", uniforms: {} as Record<string, { value: number[] }> }; // prettier-ignore
    (beard.material as Material).onBeforeCompile(shader as never, null as never);
    const open = EXPRESSIONS.indexOf("open");
    expect(skin.morphTargetInfluences![open]).toBeGreaterThan(0);
    expect(shader.uniforms.pulls.value[PULLS.indexOf("open")]).toBe(
      skin.morphTargetInfluences![open],
    );
    expect(shader.vertexShader).toContain("pull7");
    expect(beard.geometry.attributes.pull7.count).toBe(beard.geometry.attributes.position.count);
    person.setHeadless!(true);
    expect(count()).toBe(2);
    person.setDistance(40);
    expect(count()).toBe(2);
    person.setHeadless!(false);
    expect(count()).toBe(4);
    library.dispose();
  });

  it("has simpler hair up close until all the single ones have grown", async () => {
    const library = await loadCharacterLibrary({ quality: "high", baseUrl: "/", faces: [LONG_HAIRED] }); // prettier-ignore
    await library.welcome([{ id: "t:ann", look: look({ hair: "straight", hairLength: 1 }) }]);
    const person = library.create({ id: "t:ann", kind: "player", look: null, jerseyName: "", jerseyNumber: "1", head: "cap", glove: "none", throws: "R", catcherGear: false }); // prettier-ignore
    person.setDistance(2);
    const corners = () => {
      const [, , hair, ...more] = person.object.children.filter((o) => (o as SkinnedMesh).isSkinnedMesh && o.visible) as SkinnedMesh[]; // prettier-ignore
      expect(more).toEqual([]);
      return hair.geometry.attributes.position.count;
    };
    const simple = corners();
    // It takes many pictures, and nothing shows before all of it is there.
    let pictures = 1;
    for (; library.tend!(0.01); pictures++) if (corners() !== simple) break;
    expect(pictures).toBeGreaterThan(20);
    library.tend!(Infinity);
    expect(corners()).toBeGreaterThan(simple * 3);

    // Whoever leaves before that takes the barber's time from nobody else.
    await library.welcome([{ id: "t:bob", look: look({ hair: "curly" }) }]);
    const gone = library.create({ id: "t:bob", kind: "player", look: null, jerseyName: "", jerseyNumber: "2", head: "cap", glove: "none", throws: "R", catcherGear: false }); // prettier-ignore
    gone.setDistance(2);
    expect(library.tend!(0.01)).toBe(true);
    gone.dispose();
    expect(library.tend!(0.01)).toBe(false);
    library.dispose();
  });

  it("shares painted pictures, and only throws away what it painted", () => {
    const canvas = () => {
      const size = 64;
      const pixels = () => ({ data: new Uint8ClampedArray(size * size * 4).fill(150) });
      const context = { drawImage: vi.fn(), getImageData: pixels, createImageData: pixels, putImageData: vi.fn() }; // prettier-ignore
      return { width: size, height: size, getContext: () => context };
    };
    vi.stubGlobal("document", { createElement: canvas });
    const photo = { color: new Texture({ width: 64 }), normal: new Texture({ width: 64 }) };
    const spec = { id: "ann", kind: "player" } as const;
    const wearing = (features?: PlayerFeatures) =>
      createIdentity(spec, { face: LONG_HAIRED, tint: 1, beard: [0, 0, 0], features });
    const painted = new PaintedFaces(photo);
    expect(painted.wear(photo, wearing()).color).toBe(photo.color);
    expect(painted.wear(photo, wearing({ lips: 1 })).color).toBe(photo.color);

    const eyes = painted.wear(photo, wearing({ eyeColor: "#4d7a3a" }));
    expect(eyes.color).not.toBe(photo.color);
    expect(eyes.normal).toBe(photo.normal);
    // A slider that only moves the skin paints nothing new.
    expect(painted.wear(photo, wearing({ eyeColor: "#4d7a3a", jaw: 0.3 })).color).toBe(eyes.color);

    const [gone, kept] = [vi.fn(), vi.fn()];
    eyes.color.addEventListener("dispose", gone);
    photo.normal.addEventListener("dispose", kept);
    eyes.release();
    eyes.release();
    expect(gone).not.toHaveBeenCalled();
    painted.dispose();
    expect(gone).toHaveBeenCalledOnce();
    expect(kept).not.toHaveBeenCalled();
  });
});
