import { type BufferAttribute, type BufferGeometry, Color, ConeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three"; // prettier-ignore

import { BASKET, basketSpot, type LooseBall, spareSpot } from "../../field/ballBasket";
import type { Vec3 } from "../../field/geometry";
import { CAGE, NET, type NetHit, openSide, pushedBy, SCREEN } from "../../field/practiceNets";
import { baseballMaterial, baseballShape } from "../scene/baseball";
import { meshTexture } from "./fences";
import { MeshBuilder, type Point } from "./meshBuilder";
import { sheer } from "./sheer";
import { createTimingFrame, type ZoneHelp } from "./timingFrame";

/** What is rolled onto the field for batting practice. */
export interface PracticeGear {
  group: Group;
  /** Leaves a cone where a ball came down. The longest one stands out until a longer one. */
  mark(at: Vec3, isLongest: boolean): void;
  /** Pushes the net out where a ball flew into it, `since` seconds ago. */
  push(hit: Pick<NetHit, "at" | "way"> | null, since: number): void;
  /** The balls for the pitcher, in the basket or on their way there. Those of the catcher stay. */
  fill(balls: readonly LooseBall[]): void;
  /** Shows the strike zone and when to swing, or neither. */
  help(help: ZoneHelp | null): void;
  dispose(): void;
}

const STEEL = "#1d2a2b";
const PADDING = "#0f3d3a";
const TUBE = 0.06;

/** Mesh squares to a metre of net. */
const CELLS = 5;

/** Metres. Net is drawn in pieces about this big, so that it can bulge. */
const PIECE = 0.3;

/** A sheet of net between two lines, `low` and `high`, which are as long as each other. */
const hang = (net: MeshBuilder, low: readonly [Point, Point], high: readonly [Point, Point]) => {
  const reach = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const along = (a: Point, b: Point, k: number): Point => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
  // Whole squares of mesh, so that the pieces meet without a seam.
  const tall = Math.round(reach(low[0], high[0]) * CELLS);
  const rows = Math.max(1, Math.round(tall / (PIECE * CELLS)));
  const columns = Math.ceil(reach(...low) / PIECE);
  const line = (row: number): Point[] =>
    Array.from({ length: columns + 1 }, (_, i) =>
      along(along(low[0], high[0], row / rows), along(low[1], high[1], row / rows), i / columns),
    );
  const squares = Math.round(tall / rows);
  for (let row = 0; row < rows; row++)
    net.strip(line(row), line(row + 1), "#ffffff", [CELLS, squares]);
};

const addCage = (steel: MeshBuilder, net: MeshBuilder): void => {
  const { half, height, mouth, back } = CAGE;
  const corner = (x: number, y: number, z: number): Point => [x * half, y, z];
  for (const x of [-1, 1]) {
    for (const z of [mouth, (mouth + back) / 2, back])
      steel.beam(corner(x, 0, z), corner(x, height, z), TUBE, STEEL);
    for (const y of [0.05, height])
      steel.beam(corner(x, y, mouth), corner(x, y, back), TUBE, STEEL);
    hang(net, [corner(x, 0, mouth), corner(x, 0, back)], [corner(x, height, mouth), corner(x, height, back)]); // prettier-ignore
  }
  for (const z of [mouth, back]) steel.beam(corner(-1, height, z), corner(1, height, z), TUBE, STEEL); // prettier-ignore
  steel.beam(corner(-1, 0.05, back), corner(1, 0.05, back), TUBE, STEEL);
  hang(net, [corner(-1, 0, back), corner(1, 0, back)], [corner(-1, height, back), corner(1, height, back)]); // prettier-ignore
  hang(net, [corner(-1, height, mouth), corner(-1, height, back)], [corner(1, height, mouth), corner(1, height, back)]); // prettier-ignore
};

/** Shaped like an L, with the corner cut out on the side the pitcher throws from. */
const addScreen = (steel: MeshBuilder, net: MeshBuilder, arm: "L" | "R"): void => {
  const { z, half, height, low } = SCREEN;
  const open = openSide(arm);
  const at = (x: number, y: number): Point => [x * open, y, z];
  const outline = [at(-half, 0), at(-half, height), at(0, height), at(0, low), at(half, low), at(half, 0)]; // prettier-ignore
  outline.forEach((from, i) => steel.beam(from, outline[(i + 1) % outline.length]!, 0.09, PADDING));
  for (const x of [-half, half]) steel.beam([x, 0.04, z - 0.6], [x, 0.04, z + 0.6], TUBE, STEEL);
  hang(net, [at(-half, 0), at(half, 0)], [at(-half, low), at(half, low)]);
  hang(net, [at(-half, low), at(0, low)], [at(-half, height), at(0, height)]);
};

const WIRES = 4;
/** On four legs, open at the top, with sides that the balls can be seen through. */
const addBasket = (steel: MeshBuilder, [x, ground, z]: Vec3): void => {
  const { half, floor, rim } = BASKET;
  const at = (dx: number, y: number, dz: number): Point => [
    x + dx * half,
    ground + y,
    z + dz * half,
  ];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const; // prettier-ignore
  corners.forEach(([a, b], i) => {
    const [c, d] = corners[(i + 1) % 4]!;
    steel.beam(at(a * 1.15, 0, b * 1.15), at(a, rim, b), 0.025, STEEL);
    steel.beam(at(a, rim, b), at(c, rim, d), 0.025, STEEL);
    steel.beam(at(a, floor, b), at(c, floor, d), 0.015, STEEL);
    for (let n = 1; n < WIRES; n++) {
      const [k, m] = [a + ((c - a) * n) / WIRES, b + ((d - b) * n) / WIRES];
      steel.beam(at(k, floor, m), at(k, rim, m), 0.006, STEEL);
      if (i < 2) steel.beam(at(k, floor, m), at(i ? -k : k, floor, i ? m : -m), 0.006, STEEL);
    }
  });
};

/** The catcher's basket never runs out. Nobody sees under its top layer. */
const spareBalls = (arm: "L" | "R"): LooseBall[] => {
  const [x, y, z] = spareSpot(arm);
  return Array.from({ length: 16 }, (_, i) => ({
    at: [
      x + ((i % 4) - 1.5) * 0.085,
      y + BASKET.rim - 0.1 + 0.02 * Math.sin(i * 2.3),
      z + (Math.floor(i / 4) - 1.5) * 0.085,
    ],
    turn: [Math.sin(i), 0, 0, Math.cos(i)],
  }));
};

/** Those in both baskets, in the catcher's hand, in the air and beside the basket. */
const MOST_BALLS = 80;
const PILE_DETAIL = 4;
const createBalls = (spare: readonly LooseBall[]) => {
  // The game's own ball, with fewer corners, since there are so many.
  const geometry = baseballShape(PILE_DETAIL);
  const paint = baseballMaterial();
  paint.emissiveIntensity = 0;
  const balls = new InstancedMesh(geometry, paint, MOST_BALLS);
  balls.count = 0;
  // Those below lie in the shade of those on top.
  balls.castShadow = balls.receiveShadow = true;
  // Some are thrown in from afar, and the box that decides whether to draw them is made once.
  balls.frustumCulled = false;
  const [matrix, place, turned, size] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(1, 1, 1)]; // prettier-ignore
  const put = (loose: readonly LooseBall[], first: number) => {
    balls.count = Math.min(first + loose.length, MOST_BALLS);
    for (let i = first; i < balls.count; i++) {
      const { at, turn } = loose[i - first]!;
      balls.setMatrixAt(i, matrix.compose(place.set(...at), turned.set(...turn), size));
    }
    balls.instanceMatrix.needsUpdate = true;
  };
  put(spare, 0);
  return {
    balls,
    fill: (loose: readonly LooseBall[]) => put(loose, spare.length),
    dispose: () => {
      balls.dispose();
      geometry.dispose();
      paint.dispose();
    },
  };
};

/** Metres around a ball in which the net goes with it. */
const BULGE = 0.45;

/** Moves the corners of the net's pieces out and back. */
const createBulge = (geometry: BufferGeometry) => {
  const position = geometry.getAttribute("position") as BufferAttribute;
  const still = Float32Array.from(position.array);
  let isStill = true;
  return (hit: Pick<NetHit, "at" | "way"> | null, since: number): void => {
    const depth = hit && since < NET.still ? pushedBy(since) : 0;
    if (!hit || depth === 0) {
      if (isStill) return;
      position.array.set(still);
      position.needsUpdate = true;
      isStill = true;
      return;
    }
    const { at, way } = hit;
    const axis = way.findIndex((v) => v !== 0) as 0 | 1 | 2;
    for (let i = 0; i < still.length; i += 3) {
      const off = [0, 1, 2].map((n) => still[i + n]! - at[n]!);
      const away = Math.hypot(...off);
      if (away > BULGE * 3 || Math.abs(off[axis]!) > 0.02) continue;
      position.array[i + axis] =
        still[i + axis]! + way[axis] * depth * Math.exp(-((away / BULGE) ** 2));
    }
    position.needsUpdate = true;
    isStill = false;
  };
};

const CONE = { radius: 0.24, height: 0.5, longest: 1.7 } as const;
/** The oldest cones make way. */
const MOST_CONES = 60;

const createCones = () => {
  const geometry = new ConeGeometry(CONE.radius, CONE.height, 12);
  geometry.translate(0, CONE.height / 2, 0);
  const paint = new MeshStandardMaterial({ roughness: 0.7 });
  const cones = new InstancedMesh(geometry, paint, MOST_CONES + 1);
  cones.count = 0;
  // They are all over the field, and the box that decides whether to draw them is made once.
  cones.frustumCulled = false;
  const plain = new Color("#f4efe4");
  const put = (index: number, at: Vec3, size: number, color: Color) => {
    cones.setMatrixAt(index, new Matrix4().makeScale(size, size, size).setPosition(...at));
    cones.setColorAt(index, color);
  };
  let marked = 0;
  // The first is for the longest, and has no size before there is one.
  put(0, [0, 0, 0], 0, new Color("#f2762e"));
  return {
    cones,
    mark: (at: Vec3, isLongest: boolean) => {
      if (isLongest) put(0, at, CONE.longest, new Color("#f2762e"));
      put(1 + (marked % MOST_CONES), at, 1, plain);
      marked += 1;
      cones.count = 1 + Math.min(marked, MOST_CONES);
      cones.instanceMatrix.needsUpdate = true;
      if (cones.instanceColor) cones.instanceColor.needsUpdate = true;
    },
    dispose: () => {
      cones.dispose();
      geometry.dispose();
      paint.dispose();
    },
  };
};

export const createPracticeGear = (arm: "L" | "R"): PracticeGear => {
  const steel = new MeshBuilder();
  const net = new MeshBuilder();
  addCage(steel, net);
  addScreen(steel, net, arm);
  addBasket(steel, basketSpot(arm));
  addBasket(steel, spareSpot(arm));
  const texture = meshTexture();
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const netting = sheer(texture, "#0c1011", 0.6);
  const frame = new Mesh(steel.build(), paint);
  frame.castShadow = frame.receiveShadow = true;
  const sheet = new Mesh(net.build(), netting);
  sheet.renderOrder = 5;
  const group = new Group();
  const { cones, mark, dispose } = createCones();
  const pile = createBalls(spareBalls(arm));
  const timing = createTimingFrame();
  group.add(frame, sheet, cones, timing.group, pile.balls);
  return {
    group,
    mark,
    fill: pile.fill,
    help: timing.help,
    push: createBulge(sheet.geometry),
    dispose: () => {
      dispose();
      pile.dispose();
      timing.dispose();
      group.removeFromParent();
      frame.geometry.dispose();
      sheet.geometry.dispose();
      paint.dispose();
      netting.dispose();
      texture.dispose();
    },
  };
};
