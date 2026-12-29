import { InstancedMesh, Matrix4, Mesh, type Object3D, Scene, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";

import { matSpread } from "../../field/groundCare";
import type { ActorSegment, ActorTrack } from "../../timeline/types";
import { CrewGear } from "./CrewGear";

type Tool = "mat" | "hose" | "cart";
const worker = (n: number, tool: Tool, over: Partial<ActorTrack> = {}): ActorTrack => {
  const motion = ({ mat: "crew_pull", hose: "crew_hose", cart: "crew_cart" } as const)[tool];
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

  it("leaves nothing behind", () => {
    show([worker(0, "mat")], 5);
    gear!.dispose();
    gear = null;
    expect(scene.children).toHaveLength(0);
  });
});
