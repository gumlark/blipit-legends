import { InstancedMesh, Matrix4, Mesh, type Object3D, Scene, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";

import {
  BATTERS_BOX,
  BOX_ROUND,
  boxOutline,
  fromBox,
  matSpread,
  STENCIL_AHEAD,
} from "../../field/groundCare";
import { LAYING } from "../../motion/clips/groundsWork";
import { bucketOf } from "../../timeline/bucket";
import { handPoint } from "../../timeline/sampling";
import type { ActorSegment, ActorTrack } from "../../timeline/types";
import { CrewGear } from "./CrewGear";

type Tool = NonNullable<ActorTrack["equipment"]["tool"]>;
const worker = (n: number, tool: Tool, over: Partial<ActorTrack> = {}): ActorTrack => {
  const motion = (
    {
      mat: "crew_pull",
      hose: "crew_hose",
      cart: "crew_cart",
      stencil: "crew_carry",
      bucket: "bucket_walk",
      brush: "umpire_dust",
    } as const
  )[tool];
  const segment: ActorSegment = { t0: 0, t1: 10, motion, offset: 0, params: { side: "R" } };
  const moves = tool === "hose" ? 0 : 20;
  return {
    role: `crew_${n}`,
    team: null,
    playerId: null,
    physique: { height: 1, power: 0, heavy: 0, lean: 0 },
    throws: "R",
    reaches: [],
    equipment: { head: "cap", glove: "none", tool },
    visible: [0, 10],
    path: [
      { t: 0, at: [0, -45], yaw: 0 },
      { t: 10, at: [0, -45 + moves], yaw: 0 },
    ],
    segments: [segment],
    ...over,
  };
};

const scene = new Scene();
let gear: CrewGear | null = null;
const show = (actors: ActorTrack[], time: number): Object3D => {
  gear ??= new CrewGear(scene);
  gear.update(actors, time);
  return scene.children[0];
};
afterEach(() => {
  gear?.dispose();
  gear = null;
});

const seen = (group: Object3D): Object3D[] => group.children.filter(({ visible }) => visible);
const sizes = (many: InstancedMesh): number[] => {
  const [matrix, size] = [new Matrix4(), new Vector3()];
  return Array.from({ length: many.count }, (_, i) => {
    many.getMatrixAt(i, matrix);
    return size.setFromMatrixScale(matrix).x;
  });
};

describe("what the grounds crew works with", () => {
  it("is not in the picture while nobody uses it", () => {
    const nobody = worker(0, "mat", { visible: [4, 10] });
    expect(show([nobody], 2).visible).toBe(false);
    expect(show([nobody], 5).visible).toBe(true);
    expect(show([nobody], 11).visible).toBe(false);
  });

  it("pulls one mat behind each of them, with a bar and two ropes", () => {
    const pair = [worker(0, "mat"), worker(1, "mat")];
    pair[1].path = pair[1].path.map((key) => ({ ...key, at: [6, key.at[1]] }));
    expect(seen(show(pair, 5))).toHaveLength(8);
    expect(seen(show(pair.slice(0, 1), 5))).toHaveLength(4);
    const [mat] = seen(show(pair, 5)).filter((one) => one instanceof Mesh);
    // Walking toward the plate, at z -35, with the mat behind.
    expect(mat.position.z).toBeLessThan(-36.5);
    expect(mat.position.z).toBeGreaterThan(-38.5);
  });

  it("folds a mat on the grass outside the lines, and spreads it on the dirt", () => {
    expect(matSpread([0, -40])).toBe(1);
    expect(matSpread([30, -10])).toBeLessThan(0.5);
    expect(matSpread([20, -21])).toBeGreaterThan(matSpread([21, -20]));
  });

  it("sprays only while the hose is open", () => {
    const hose = worker(0, "hose");
    const water = (time: number): number => {
      const [, drops] = show([hose], time).children.filter((one) => one instanceof InstancedMesh);
      return drops.visible ? sizes(drops).filter((size) => size > 0).length : 0;
    };
    expect(water(0.2)).toBe(0);
    expect(water(5)).toBeGreaterThan(200);
    expect(water(9.9)).toBeLessThan(water(5));
  });

  it("shows the same water at the same moment, whatever was shown before", () => {
    const hose = worker(0, "hose");
    const at = (time: number): number[] => {
      const [, drops] = show([hose], time).children.filter((one) => one instanceof InstancedMesh);
      return [...drops.instanceMatrix.array];
    };
    const first = at(5);
    at(8);
    expect(at(5)).toEqual(first);
  });

  it("has the chalk cart ahead of whoever pushes it", () => {
    const [cart] = seen(show([worker(0, "cart")], 5));
    expect(cart.position.z).toBeCloseTo(-35 + 0.98, 1);
  });

  it("carries the stencil upright, and lays it flat in front", () => {
    let person = worker(0, "stencil");
    const lies = (time: number): { frame: Object3D; tilt: number } => {
      const [frame] = seen(show([person], time));
      return { frame, tilt: new Vector3(0, 1, 0).applyQuaternion(frame.quaternion).y };
    };
    expect(Math.abs(lies(5).tilt)).toBeLessThan(0.01);
    person = worker(0, "stencil");
    // Laid from beside the box, gone round, and lifted from the same place.
    const [x, z] = fromBox(1, [STENCIL_AHEAD, 0]);
    const round = [
      [STENCIL_AHEAD, 1.4],
      [-STENCIL_AHEAD, 1.4],
      [-STENCIL_AHEAD, -1.4],
      [STENCIL_AHEAD, -1.4],
      [STENCIL_AHEAD, 0],
    ] as const;
    person.path = [
      { t: 0, at: [x, z], yaw: -Math.PI / 2 },
      { t: 2, at: [x, z], yaw: -Math.PI / 2 },
      ...round.map((spot, i) => ({ t: 3 + i, at: fromBox(1, [...spot]), yaw: -Math.PI / 2 })),
    ];
    person.segments = (
      [
        ["crew_lay", 0, 2],
        ["crew_chalk", 2, 7],
        ["crew_lift", 7, 7 + LAYING.seconds],
      ] as const
    ).map(([motion, t0, t1]) => ({ ...person.segments[0], motion, t0, t1 }));
    // It stays where it was put while they walk round it.
    for (const time of [1.5, 3.5, 5, 6.5]) {
      const { frame, tilt } = lies(time);
      expect(tilt).toBeCloseTo(1);
      expect(frame.position.x).toBeCloseTo(BATTERS_BOX.at[0]);
      expect(frame.position.z).toBeCloseTo(BATTERS_BOX.at[1]);
      expect(frame.position.y).toBeLessThan(0.1);
    }
    // On the way down and up no corner of it is in the ground, and it doesn't pass through them.
    for (let since = 0; since < LAYING.down; since += 0.1)
      for (const time of [since, 7 + LAYING.seconds - since - 0.001]) {
        const { frame: moving } = lies(time);
        moving.updateMatrixWorld();
        for (const [a, b] of [
          [-0.7, -1],
          [0.7, -1],
          [-0.7, 1],
          [0.7, 1],
        ])
          expect(moving.localToWorld(new Vector3(a, 0, b)).y).toBeGreaterThan(-0.01);
        const normal = new Vector3(0, 1, 0).applyQuaternion(moving.quaternion);
        const away = new Vector3(x, moving.position.y, z).sub(moving.position).dot(normal);
        expect(Math.abs(away)).toBeGreaterThanOrEqual(moving.position.y > 0.5 ? 0.3 : 0);
      }
  });

  it("has a slot in the stencil exactly where the line goes", () => {
    const person = worker(0, "stencil");
    const [frame] = seen(show([person], 5));
    const boards = frame.children.filter((one): one is Mesh => one instanceof Mesh);
    const covered = Array.from({ length: 600 }, (_, i) => boxOutline((i / 600) * BOX_ROUND)).filter(
      ([x, z]) =>
        boards.some(
          ({ position, scale }) =>
            Math.abs(x - position.x) < scale.x / 2 && Math.abs(z - position.z) < scale.z / 2,
        ),
    );
    // Only the ties cross it.
    expect(covered.length / 600).toBeLessThan(0.05);
  });

  it("hangs a bucket from the hand by its bail, and tips it as it is poured", () => {
    const segment = { t0: 0, t1: 10, offset: 0, params: { side: "R" } } as const;
    const pours = worker(0, "bucket", { segments: [{ ...segment, motion: "bucket_pour" }] });
    const opensTo = (time: number): number => {
      const [bucket] = seen(show([pours], time));
      const [pail] = bucket.children;
      return new Vector3(0, 1, 0).applyQuaternion(pail.quaternion).y;
    };
    expect(opensTo(0.5)).toBeCloseTo(1);
    // Farther over than on its side.
    expect(opensTo(3.15)).toBeLessThan(-0.35);
    expect(opensTo(4)).toBeCloseTo(1);
    const { at } = bucketOf(pours, 0.5);
    const hand = handPoint(pours, 0.5, "throwing");
    expect(Math.hypot(at[0] - hand[0], at[2] - hand[2])).toBeLessThan(0.08);
    expect(hand[1] - at[1]).toBeGreaterThan(0.1);
  });

  it("leaves nothing behind", () => {
    show([worker(0, "mat")], 5);
    gear!.dispose();
    gear = null;
    expect(scene.children).toHaveLength(0);
  });
});
