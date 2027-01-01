import "./inflate.testHelper";

import { readFileSync } from "node:fs";
import type { InstancedBufferGeometry, Mesh, MeshLambertMaterial } from "three";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  PerspectiveCamera,
  StaticDrawUsage,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";

import type { QualityLevel, TeamLook } from "../../types";
import { buildSeats, handsNear } from "../stands";
import { createCrowd } from ".";
import { plainFaces } from "./faces";
import { FLAT_PIXELS, FLAT_POSES, FLAT_SIDES, flatPoseOf } from "./flatSheet";
import { parseCrowd } from "./library";
import { flatNodes, spectatorNodes } from "./spectatorNodes";

vi.mock("./letters", async () => {
  const three = await import("three");
  return { createLetters: () => new three.Texture() };
});

const file = readFileSync("public/broadcast/ballpark/crowd.bin");
const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
const teams: readonly [TeamLook, TeamLook] = [
  { primary: "#1f4e8c", secondary: "#f2b632", home: false, abbreviation: "HAR" },
  { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" },
];
const library = await parseCrowd(bytes, plainFaces(1), new Texture());
const bodiesOnly = await parseCrowd(bytes, plainFaces(1));
const open = (quality: QualityLevel, share = 1, from = library, native = false) =>
  createCrowd({
    library: from,
    quality,
    teams,
    identity: "x",
    attendance: { share, seed: 9 },
    ...(native && { material: spectatorNodes, flatMaterial: flatNodes }),
  });
type Crowd = ReturnType<typeof open>;

const cameraAt = (from: [number, number, number], to: [number, number, number], fov: number) => {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 3000);
  camera.position.set(...from);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  return camera;
};
const pitching = cameraAt([6, 9, -125], [0, 1.4, 0], 9);
const wide = cameraAt([0, 16, -128], [0, 6, 20], 55);
const nearStands = cameraAt([3, 2.4, 14.5], [5.5, 3.1, 21.5], 22);

const meshes = (crowd: Crowd, set = 0) => (crowd.group.children[set]?.children ?? []) as Mesh[];
const pictures = (crowd: Crowd, set = 0) => meshes(crowd, set).find((m) => m.name === "far fans");
const triangles = (crowd: Crowd): number =>
  meshes(crowd).reduce((sum, { geometry }) => {
    const g = geometry as InstancedBufferGeometry;
    return sum + (g.index!.count / 3) * g.instanceCount;
  }, 0);
/** Who is drawn as a picture, and what they do. */
const cards = (crowd: Crowd, set = 0) => {
  const g = pictures(crowd, set)!.geometry as InstancedBufferGeometry;
  const card = g.getAttribute("card");
  return Array.from({ length: g.instanceCount }, (_, k) => ({
    id: card.getX(k),
    body: Math.floor(card.getY(k) / FLAT_POSES.length),
    pose: card.getY(k) % FLAT_POSES.length,
    lift: card.getZ(k),
  }));
};
const seats = buildSeats();
const seatsIn = (camera: PerspectiveCamera): number =>
  seats.filter(({ x, y, z }) => {
    const p = new Vector3(x, y + 0.8, z).project(camera);
    return Math.abs(p.x) < 1.15 && Math.abs(p.y) < 1.15 && p.z < 1;
  }).length;

// Thousands of seats and people take a while on a busy build machine.
vi.setConfig({ testTimeout: 300_000 });

describe("far-off fans", () => {
  it.each(["low", "medium", "high", "ultra"] as const)(
    "matches native and GL attendance, card poses and geometry through a camera cut on %s",
    (quality) => {
      const gl = open(quality);
      const gpu = open(quality, 1, library, true);
      const disposed = vi.fn();
      try {
        for (const [time, camera] of [
          [5, pitching],
          [6, nearStands],
          [6, wide],
        ] as const) {
          for (const crowd of [gl, gpu]) {
            crowd.update(time, camera);
            if (camera === pitching) crowd.react("roar", 1, 1);
          }
          expect(gpu.shown).toEqual(gl.shown);
          expect(triangles(gpu)).toBe(triangles(gl));
          if (gpu.shown[4]) expect(cards(gpu)).toEqual(cards(gl));
        }
        if (quality === "low") expect(gpu.shown[4]).toBeGreaterThan(3000);
        const picture = pictures(gpu);
        expect(Boolean(picture)).toBe(Boolean(pictures(gl)));
        if (!picture) return;
        expect(picture.material).toHaveProperty("isNodeMaterial", true);
        expect(picture.geometry.index?.count).toBe(6);
        gpu.setLight(0.55);
        expect((picture.material as MeshLambertMaterial).color.r).toBeCloseTo(0.55);
        picture.geometry.addEventListener("dispose", disposed);
        (picture.material as MeshLambertMaterial).addEventListener("dispose", disposed);
      } finally {
        gl.dispose();
        gpu.dispose();
      }
      expect(disposed).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps the same body-only fallback when the native sheet is missing", () => {
    const gl = open("low", 1, bodiesOnly);
    const gpu = open("low", 1, bodiesOnly, true);
    try {
      for (const crowd of [gl, gpu]) crowd.update(5, wide);
      expect(pictures(gpu)).toBeUndefined();
      expect(gpu.shown[4]).toBe(0);
      expect(gpu.shown[3]).toBeGreaterThan(0);
      expect(gpu.shown).toEqual(gl.shown);
      expect(triangles(gpu)).toBe(triangles(gl));
    } finally {
      gl.dispose();
      gpu.dispose();
    }
  });

  it.each(["low", "medium", "high", "ultra"] as const)(
    "fill the picture for a final at %s, and leave a small crowd small",
    (quality) => {
      for (const camera of [pitching, wide]) {
        const taken = (share: number): number => {
          const crowd = open(quality, share);
          crowd.update(5, camera);
          const people = crowd.shown.reduce((a, b) => a + b);
          crowd.dispose();
          return people / seatsIn(camera);
        };
        const [full, small] = [taken(1), taken(0.45)];
        expect(full).toBeGreaterThan(0.93);
        expect(small).toBeLessThan(full * 0.8);
      }
    },
  );

  it("cost Low next to nothing in the shot of every pitch, and save a lot in a wide one", () => {
    const cost = (from: typeof library, camera: PerspectiveCamera): number => {
      const crowd = open("low", 1, from);
      crowd.update(5, camera);
      const total = triangles(crowd);
      crowd.dispose();
      return total;
    };
    expect(cost(library, pitching)).toBeLessThan(cost(bodiesOnly, pitching) * 1.15);
    expect(cost(library, wide)).toBeLessThan(cost(bodiesOnly, wide) * 0.1);
  });

  it.each(["low", "high"] as const)("get a body as soon as they are seen from near at %s", (q) => {
    const crowd = open(q);
    crowd.update(5, nearStands);
    expect(crowd.shown[4]).toBe(0);
    expect(pictures(crowd)!.visible).toBe(false);
    crowd.update(5, wide);
    expect(crowd.shown[4]).toBeGreaterThan(3000);
    crowd.dispose();
  });

  it("jump up with everybody else, and do the same again after seeking back", () => {
    const crowd = open("low");
    const up = () => cards(crowd).filter((c) => c.pose >= 2).length / cards(crowd).length;
    crowd.update(20, pitching);
    const before = cards(crowd);
    expect(up()).toBeLessThan(0.1);
    crowd.react("roar", 1, 1);
    crowd.update(23, pitching);
    expect(up()).toBeGreaterThan(0.6);
    expect(cards(crowd).every((c) => c.lift >= 0 && c.lift < 0.5)).toBe(true);
    crowd.update(19, pitching);
    crowd.update(20, pitching);
    expect(cards(crowd)).toEqual(before);
    crowd.dispose();
  });

  it.each([false, true])("reuse unchanged cards while the camera stays (native %s)", (native) => {
    const crowd = open("low", 1, library, native);
    crowd.update(20, pitching);
    const drawn = pictures(crowd)!.geometry.getAttribute("card") as InstancedBufferAttribute;
    expect(drawn.usage).toBe(native ? StaticDrawUsage : DynamicDrawUsage);
    const version = () => drawn.version;
    const first = version();
    crowd.update(20.05, pitching);
    expect(version()).toBe(first);
    crowd.update(20.2, pitching);
    expect(version()).toBeGreaterThan(first);
    crowd.dispose();
  });

  it.each(["low", "medium", "high"] as const)(
    "are each drawn once, however slowly a paused picture zooms at %s",
    (quality) => {
      const crowd = open(quality);
      const zoomed = (fov: number) => cameraAt([6, 9, -125], [0, 1.4, 0], fov);
      for (const [from, by] of [[4, 1.02], [24, 1 / 1.02]] as const) // prettier-ignore
        for (let k = 0, fov = from; k < 60; k++, fov *= by) {
          crowd.update(20, zoomed(fov));
          const fans = meshes(crowd).flatMap((mesh) => {
            const g = mesh.geometry as InstancedBufferGeometry;
            // Those are on the stairs, not in a seat.
            if (g.getAttribute("spot")) return [];
            const who = g.getAttribute("card") ?? g.getAttribute("pose");
            return Array.from({ length: mesh.visible ? g.instanceCount : 0 }, (_, i) =>
              who.getX(i),
            );
          });
          expect(new Set(fans).size).toBe(fans.length);
          expect(fans.length).toBe(crowd.shown.reduce((a, b) => a + b));
        }
      crowd.dispose();
    },
  );

  it("have a body to go for a ball with", () => {
    const at = handsNear(44, -14)!;
    const camera = cameraAt([-40, 6, -60], [...at], 12);
    const crowd = open("low");
    crowd.update(20, camera);
    const before = crowd.shown[4]!;
    expect(before).toBeGreaterThan(50);
    crowd.expect({ at, seconds: 1 });
    crowd.update(20.5, camera);
    expect(crowd.shown[4]).toBeLessThan(before);
    crowd.dispose();
  });

  it("are in a second camera's picture too", () => {
    const crowd = open("medium");
    crowd.update(20, nearStands);
    crowd.film(20, wide)();
    expect(cards(crowd, 1).length).toBeGreaterThan(1000);
    crowd.dispose();
  });

  it("go dark with the rest of the stands", () => {
    const crowd = open("medium");
    crowd.update(5, wide);
    crowd.film(5, wide)();
    crowd.setLight(0.62);
    const all = [...meshes(crowd), ...meshes(crowd, 1)];
    expect(all.length).toBeGreaterThan(50);
    for (const mesh of all) expect((mesh.material as MeshLambertMaterial).color.r).toBe(0.62);
    crowd.dispose();
  });

  it("have a picture for every pose of every body", () => {
    for (const pose of library.header.poses) expect(FLAT_POSES[flatPoseOf(pose)]).toBeDefined();
    FLAT_POSES.forEach((pose, k) => expect(flatPoseOf(pose)).toBe(k));
    const sheet = readFileSync("public/broadcast/ballpark/flat.webp");
    expect(sheet.toString("latin1", 12, 16)).toBe("VP8 ");
    expect(sheet.readUInt16LE(26) & 0x3fff).toBe(
      2 * FLAT_POSES.length * FLAT_SIDES * FLAT_PIXELS.width,
    );
    expect(sheet.readUInt16LE(28) & 0x3fff).toBe(library.bodies.length * FLAT_PIXELS.height);
  });
});
