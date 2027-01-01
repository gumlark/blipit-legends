import "./inflate.testHelper";

import { readFileSync } from "node:fs";
import {
  type InstancedBufferGeometry,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Texture,
  Vector3,
} from "three";
import { afterAll, describe, expect, it, vi } from "vitest";

import type { QualityLevel, TeamLook } from "../../types";
import { buildSeats } from "../stands";
import { seedOf } from "../variety";
import { createView } from "../visibility";
import { createCrowd } from ".";
import { plainFaces } from "./faces";
import { parseCrowd } from "./library";
import { seatCrowd } from "./people";
import { createWalkers, stepOf } from "./walkers";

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
const library = await parseCrowd(bytes, plainFaces(1));
const build = (quality: QualityLevel) => createCrowd({ library, quality, teams, identity: "x" });
/** One crowd of each quality does for every check that does not need a new one. */
const crowds = new Map<QualityLevel, ReturnType<typeof build>>();
const open = (quality: QualityLevel) => {
  const crowd = crowds.get(quality) ?? build(quality);
  crowds.set(quality, crowd);
  return crowd;
};
afterAll(() => crowds.forEach((crowd) => crowd.dispose()));

const cameraAt = (from: [number, number, number], to: [number, number, number], fov: number) => {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 3000);
  camera.position.set(...from);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  return camera;
};
const pitching = cameraAt([6, 9, -125], [0, 1.4, 0], 9);
/** The outfield tracking shot, from its place among the seats behind home. */
const followingToLeft = cameraAt([0, 13, 16.5], [-45, 3, -90], 9);
const nearStands = cameraAt([3, 2.4, 14.5], [5.5, 3.1, 21.5], 22);

/** Everybody the viewer sees, or with 1 the lighter crowd of a second camera. */
const batchesOf = (crowd: ReturnType<typeof open>, set: 0 | 1 = 0) =>
  crowd.group.children[set]?.children ?? [];

const drawnPeople = (crowd: ReturnType<typeof open>): Set<number> => {
  const drawn = new Set<number>();
  for (const child of batchesOf(crowd)) {
    const g = (child as Mesh).geometry as InstancedBufferGeometry;
    const pose = g.getAttribute("pose");
    for (let i = 0; i < g.instanceCount; i++) drawn.add(pose.getX(i));
  }
  return drawn;
};

/** Everything sent to the GPU this frame. */
const snapshot = (crowd: ReturnType<typeof open>): number[] =>
  batchesOf(crowd).flatMap((child) => {
    const g = (child as Mesh).geometry as InstancedBufferGeometry;
    const pose = g.getAttribute("pose") as unknown as { data: { array: Float32Array; stride: number } }; // prettier-ignore
    return Array.from(pose.data.array.slice(0, g.instanceCount * pose.data.stride));
  });
const triangles = (crowd: ReturnType<typeof open>, set: 0 | 1 = 0): number =>
  batchesOf(crowd, set).reduce((sum, child) => {
    const g = (child as Mesh).geometry as InstancedBufferGeometry;
    return sum + (g.index!.count / 3) * g.instanceCount;
  }, 0);

// Thousands of seats and people take a while on a busy build machine.
vi.setConfig({ testTimeout: 300_000 });

it("feeds the same sections, pose pairs, props and walking paths to both TV materials", async () => {
  const { spectatorNodes } = await import("./spectatorNodes");
  const gl = build("medium");
  const gpu = createCrowd({
    library,
    quality: "medium",
    teams,
    identity: "x",
    material: spectatorNodes,
  });
  try {
    for (const [n, camera] of [pitching, followingToLeft, nearStands].entries()) {
      gl.update(n, camera);
      gpu.update(n, camera);
      expect(drawnPeople(gpu).size).toBeGreaterThan(0);
      expect(snapshot(gpu)).toEqual(snapshot(gl));
      expect(triangles(gpu)).toBe(triangles(gl));
    }
    for (const mesh of batchesOf(gpu))
      expect((mesh as Mesh).material).toMatchObject({ isNodeMaterial: true });
  } finally {
    gl.dispose();
    gpu.dispose();
  }
});

describe("createCrowd", () => {
  it("keeps visible fans and walkers on Low through changes of lens, aspect and direction", () => {
    const seed = seedOf("crowd:x");
    const people = seatCrowd(buildSeats(), seed, "low", teams, undefined, false);
    const walkers = createWalkers(seed, 0.45);
    const crowd = open("low");
    const view = createView();
    const time = 5;
    // Environment lighting takes a picture of the entire park before the first TV shot.
    const overhead = new OrthographicCamera(-250, 250, 250, -250, 1, 900);
    overhead.position.set(0, 450, -40);
    overhead.lookAt(0, 0, -40);
    crowd.update(0, overhead);
    expect(crowd.shown.reduce((a, b) => a + b)).toBe(people.length);

    const check = (camera: PerspectiveCamera) => {
      camera.updateProjectionMatrix();
      crowd.update(time, camera);
      const drawn = drawnPeople(crowd);
      const p = new Vector3();
      const inFrame = ({ x, y, z }: { x: number; y: number; z: number }) => {
        p.set(x, y + 0.8, z).project(camera);
        return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1;
      };
      const visible = people.flatMap(({ seat }, i) => (inFrame(seat) ? [i] : []));
      const sections = new Set(
        view
          .sections(camera)
          .filter((s) => s.pixels > 20)
          .map((s) => s.id),
      );
      const walking = walkers.flatMap((w, i) =>
        sections.has(w.section) && inFrame(stepOf(w, time)) ? [people.length + i] : [],
      );
      expect(visible.length).toBeGreaterThan(50);
      expect([...visible, ...walking].filter((i) => !drawn.has(i))).toEqual([]);
      return {
        vendors: walking.filter((i) => walkers[i - people.length]!.vendor).length,
        sent: [...drawn].filter((i) => i >= people.length).length,
      };
    };
    // The old section-wide test submitted six walkers and 465,692 triangles in this shot.
    const pitch = check(pitching);
    expect(pitch.vendors).toBeGreaterThanOrEqual(2);
    expect(pitch.sent).toBeLessThanOrEqual(4);
    expect(triangles(crowd)).toBeLessThan(410_000);
    const lens = followingToLeft.clone();
    lens.aspect = 390 / 844;
    check(lens);
    lens.lookAt(-44, 3, -90);
    check(lens);
    lens.aspect = 16 / 9;
    check(lens);
    lens.fov = 18;
    check(lens);
    check(nearStands);
    check(cameraAt([0, 6, 0], [0, 6, -90], 40));
  });

  it("fills the pitching camera's background with hundreds of people on every tier", () => {
    const load = (["low", "medium", "high", "ultra"] as const).map((quality) => {
      const crowd = open(quality);
      crowd.update(5, pitching);
      const people = crowd.shown.reduce((a, b) => a + b);
      const cost = { people, triangles: triangles(crowd) };
      return cost;
    });
    expect(load[0]!.people).toBeGreaterThan(800);
    expect(load[0]!.triangles).toBeLessThan(700_000);
    for (let i = 1; i < 4; i++) expect(load[i]!.people).toBeGreaterThan(load[i - 1]!.people);
  });

  it("caps the most detailed bodies and spends them on the closest people", () => {
    const crowd = open("high");
    crowd.update(5, nearStands);
    expect(crowd.shown[0]).toBeGreaterThan(40);
    expect(crowd.shown[0]).toBeLessThanOrEqual(120);
  });

  it("draws everyone in the picture and nobody behind a camera that sits in the stands", () => {
    const people = seatCrowd(buildSeats(), seedOf("crowd:x"), "high", teams, undefined, false);
    const crowd = open("high");
    crowd.update(5, followingToLeft);
    const drawn = drawnPeople(crowd);
    const visible = people.flatMap(({ seat }, i) => {
      const p = new Vector3(seat.x, seat.y + 0.8, seat.z).applyMatrix4(
        followingToLeft.matrixWorldInverse,
      );
      if (p.z >= 0) return [];
      p.applyMatrix4(followingToLeft.projectionMatrix);
      return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 ? [i] : [];
    });
    expect(visible.length).toBeGreaterThan(100);
    expect(visible.filter((i) => !drawn.has(i))).toEqual([]);
    expect(crowd.shown[0]).toBeLessThanOrEqual(120);
    expect(triangles(crowd)).toBeLessThan(2_000_000);
  });

  it("finds the right people again as soon as the camera pans", () => {
    const panned = cameraAt([0, 13, 16.5], [45, 3, -90], 9);
    const crowd = open("high");
    crowd.update(5, followingToLeft);
    crowd.update(5.001, panned);
    const after = [...crowd.shown];
    const fresh = build("high");
    fresh.update(5.001, panned);
    expect(after).toEqual([...fresh.shown]);
    fresh.dispose();
  });

  it("never swaps anyone's body back and forth while the lens drifts", () => {
    const crowd = open("high");
    const bodies = (): Map<number, number> => {
      const of = new Map<number, number>();
      batchesOf(crowd).forEach((child, batch) => {
        const g = (child as Mesh).geometry as InstancedBufferGeometry;
        const pose = g.getAttribute("pose") as unknown as { data: { array: Float32Array; stride: number } }; // prettier-ignore
        for (let i = 0; i < g.instanceCount; i++)
          of.set(pose.data.array[i * pose.data.stride]!, batch);
      });
      return of;
    };
    // The lens drifts, as it does in every shot. More people are near than get the best bodies.
    const swaps = new Map<number, number>();
    let before = new Map<number, number>();
    for (let k = 0; k < 40; k++) {
      crowd.update(5 + k / 20, cameraAt([k * 0.0007 - 4, 2, -1], [-14, 4, 2], 14 - k * 0.0013));
      const now = bodies();
      for (const [who, body] of now)
        if ((before.get(who) ?? body) !== body) swaps.set(who, (swaps.get(who) ?? 0) + 1);
      before = now;
    }
    // Coming closer may change someone's body once; it must not go back again.
    expect([...swaps].filter(([, times]) => times > 1)).toEqual([]);
  });

  it("gives every geometry a normal attribute, or three.js would shade it flat", () => {
    const crowd = open("low");
    for (const mesh of batchesOf(crowd)) {
      expect((mesh as Mesh).geometry.getAttribute("normal")).toBeDefined();
    }
  });

  it("films a light crowd for a second camera and leaves the viewer's alone", () => {
    const crowd = open("medium");
    crowd.update(20, nearStands);
    const before = snapshot(crowd);
    const restore = crowd.film(20, pitching);
    const [own, light] = crowd.group.children;
    expect([own!.visible, light!.visible]).toEqual([false, true]);
    expect(triangles(crowd, 1)).toBeGreaterThan(10_000);
    expect(triangles(crowd, 1)).toBeLessThan(140_000);
    restore();
    expect([own!.visible, light!.visible]).toEqual([true, false]);
    expect(snapshot(crowd)).toEqual(before);
  });

  it("shows a second camera whole people up close, and the same ones as it pans", () => {
    const crowd = open("medium");
    const close = cameraAt([0, 6, 0], [0, 6, 30], 4);
    crowd.film(20, close)();
    // Three levels for each body; the last is for people a few pixels tall.
    const used = batchesOf(crowd, 1).flatMap((child, k) => (child.visible ? [k % 3] : []));
    expect(used.length).toBeGreaterThan(5);
    expect(used).not.toContain(2);
    const filmedAt = (turn: number): Set<number> => {
      crowd.film(20, cameraAt([0, 6, 0], [turn, 6, -90], 40))();
      return new Set(
        batchesOf(crowd, 1).flatMap((child) => {
          const g = (child as Mesh).geometry as InstancedBufferGeometry;
          const pose = g.getAttribute("pose") as unknown as { data: { array: Float32Array; stride: number } }; // prettier-ignore
          return Array.from({ length: child.visible ? g.instanceCount : 0 }, (_, i) => pose.data.array[i * pose.data.stride]!); // prettier-ignore
        }),
      );
    };
    const before = filmedAt(0);
    const after = filmedAt(0.5);
    expect(before.size).toBeGreaterThan(300);
    expect([...before].filter((i) => after.has(i)).length).toBeGreaterThan(before.size * 0.9);
  });

  it("keeps its detail right when the camera moves while paused", () => {
    const crowd = open("high");
    crowd.update(20, nearStands);
    const near = [...crowd.shown];
    crowd.update(20, cameraAt([3, 2.4, 6.5], [5.5, 3.1, 21.5], 22));
    expect(crowd.shown).not.toEqual(near);
  });

  it("leaves a seat and the view from it clear, and fills it again afterwards", () => {
    const crowd = open("medium");
    crowd.update(5, nearStands);
    const full = crowd.shown.reduce((a, b) => a + b);
    const far = ({ x, z }: { x: number; z: number }) => Math.hypot(x - 5.5, z - 22);
    const seat = buildSeats().reduce((best, next) => (far(next) < far(best) ? next : best));
    crowd.keepClear([seat.x, seat.y, seat.z]);
    crowd.update(5, nearStands);
    const without = full - crowd.shown.reduce((a, b) => a + b);
    expect(without).toBeGreaterThan(0);
    expect(without).toBeLessThan(16);
    crowd.keepClear(null);
    crowd.update(5, nearStands);
    expect(crowd.shown.reduce((a, b) => a + b)).toBe(full);
  });
});
