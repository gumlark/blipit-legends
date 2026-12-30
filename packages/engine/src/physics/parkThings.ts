import type { Ballpark } from "../contract";
import { hypot, PI } from "../math";
import type { Vector } from "./batPhysics";
import { surfaceOf, WALL } from "./environment";
import { DUGOUT, RAIL_HEIGHT, wallHeight } from "./park";
import { type ParkLine, parkLine, straights } from "./parkLine";
import type { Part, Surface, Thing, Turn, WallLine } from "./solid";

/** What a ball in the park can strike. The rules say what each of them means. */
export type ParkKind =
  | "wall"
  | "pole"
  | "rail"
  | "roof"
  /** The back and the ends of a dugout, under its roof. */
  | "dugout"
  | "seats"
  | "hill"
  | "darkWall"
  /** The big screen. */
  | "board"
  | "backstop"
  | "net";

// No measurement of a baseball against these was found: estimates, set beside the padding of a park's own wall.
const STEEL: Surface = { bounce: 0.55, grip: 0.3 };
const CONCRETE: Surface = { bounce: 0.5, grip: 0.5 };
const STANDS: Surface = { bounce: 0.3, grip: 0.6 };
const GRASSY: Surface = { bounce: 0.35, grip: 0.45 };
const CHAIN_LINK: Surface = { bounce: 0.2, grip: 0.5 };
/** It takes nearly all of the speed, and the ball drops down along it. */
const NETTING: Surface = { bounce: 0.06, grip: 0.3 };

const THICK = 0.34;
/** Metres: nothing that is lower than this is worth a shape. */
const LOWEST = 0.02;
const degrees = (angle: number) => (angle * 180) / PI;

const POLE = { top: 24, radius: 0.09 };
/** The screen of a pole, on its fair side. */
const POLE_SCREEN = { from: 3, to: 23.5, wide: 0.594 };
/** The bullpens, by degrees from center field, and what stands around them. */
const PEN = {
  from: degrees(0.44),
  to: degrees(0.66),
  /** Padding up to here in front of them, and chain link above it. */
  padding: 1.25,
  depth: 8.4,
  back: 2.3,
  side: 2.6,
};
/** The dark wall behind center field. */
const EYE = { half: degrees(0.19), out: 13.93, top: 13 };
/** A cross-section, seen along the wall: metres out from it and up. */
type Side = readonly (readonly [out: number, up: number])[];
const HILL: Side = [
  [0.34, 0],
  [0.34, 0.5],
  [8, 2.2],
  [EYE.out, 2.6],
  [EYE.out, 0],
];
const NET = { top: 9, out: 0.12, thick: 0.06, beyond: 6 };
/** The slab over a dugout reaches farther than the room under it. */
const ROOF: Side = [
  [DUGOUT.front - 0.35, DUGOUT.roof],
  [DUGOUT.front - 0.35, DUGOUT.roof + 0.32],
  [DUGOUT.back + 1, DUGOUT.roof + 0.44],
  [DUGOUT.back + 1, DUGOUT.roof],
];
/** Rail in front of a dugout: its height, and the way in at either end. */
const RAIL = { height: 1.085, thick: 0.13, door: 2.6, posts: 4 };
/** The big screen: by degrees from center, metres behind the fence, and its size. */
const BOARD = { at: degrees(-0.315), out: 21.6, half: 13.7, low: 10.9, high: 30.7 };

interface Tier {
  start: number;
  base: number;
  rows: number;
  tread: number;
  rise: number;
  growth: number;
  /** Metres from the floor of a deck to its underside. Absent for one that stands on the ground. */
  deck?: number;
}
const LOWER: Tier = { start: 0.7, base: 0.75, rows: 25, tread: 0.84, rise: 0.2, growth: 0.0105 };
const UPPER: Tier = {
  start: 17.5, base: 13.6, rows: 17, tread: 0.82, rise: 0.46, growth: 0.003, deck: 1.5,
}; // prettier-ignore
const PORCH: Tier = { ...UPPER, start: 21.5, base: 13.2, rows: 9 };
const bleacher = (start: number, base: number, rows: number): Tier => ({
  start, base, rows, tread: 0.82, rise: 0.36, growth: 0.004,
}); // prettier-ignore
/** The glass and the wall between the decks. */
const CLUB = { out: 21.95, from: 8.4, to: 13 };
/** The canopy over the last rows of the upper deck. */
const CANOPY: Side = [
  [21, 27.65],
  [21, 27.9],
  [33.8, 26.5],
  [33.8, 26.25],
];
/** The seats over a dugout begin behind its roof. */
const FIRST_OVER_DUGOUT = 3;

/** How far the wall behind a deck rises above its last row. */
const BEHIND = 1.15;

/** Rows as one sloping block. The slope steepens toward the back, so a deep deck takes two. */
const rowsAs = (tier: Tier, first = 0): Side[] => {
  const { start, base, rows, tread, rise, growth, deck } = tier;
  const nosing = (row: number): readonly [number, number] => [
    start + row * tread,
    base + row * rise + (growth * row * (row - 1)) / 2,
  ];
  const middle = Math.round((first + rows) / 2);
  const end = start + rows * tread;
  const behind = nosing(rows - 1)[1] + BEHIND;
  const cuts = rows > 20 ? [first, middle, rows] : [first, rows];
  const blocks = cuts.slice(1).map((to, i): Side => {
    const [front, back] = [nosing(cuts[i]!), nosing(to)];
    // The last row is flat to the back of its step.
    const top = nosing(to - 1);
    const under = (y: number) => (deck ? y - deck : 0);
    return [
      [front[0], under(front[1])],
      front,
      ...(to === rows ? [top, [back[0], top[1]] as const] : [back]),
      [back[0], under(top[1])],
    ];
  });
  // Every deck has a wall behind it, from the ground to above its last row.
  return [...blocks, [[end, 0], [end, behind], [end + 0.2, behind], [end + 0.2, 0]]]; // prettier-ignore
};

const name = (kind: ParkKind, of: string, i: number) => ({ id: `${kind} ${of} ${i + 1}`, kind });

/** The turn about y that takes the x axis onto a direction along the ground, without a sine. */
const along = (ux: number, uz: number): Turn => ({
  x: 0,
  y: (uz > 0 ? -1 : 1) * Math.sqrt(Math.max(0, (1 - ux) / 2)),
  z: 0,
  w: Math.sqrt(Math.max(0, (1 + ux) / 2)),
});

/** An upright wall by its line on the ground, with the open side on the left. */
const wall = ({
  id,
  kind,
  from,
  to,
  height,
  bottom = 0,
  depth = THICK,
  surface,
}: WallLine): Thing => {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const length = hypot(dx, dz);
  const [ux, uz] = [dx / length, dz / length];
  return {
    id,
    kind,
    pose: {
      // From the middle of the face back into the wall, to the right of its direction.
      position: {
        x: (from[0] + to[0]) / 2 - (uz * depth) / 2,
        y: (bottom + height) / 2,
        z: (from[1] + to[1]) / 2 + (ux * depth) / 2,
      },
      turn: along(ux, uz),
    },
    parts: [
      {
        // A little longer than the line, so that there is no gap at an outer corner.
        shape: {
          kind: "box",
          half: { x: length / 2 + 0.02, y: (height - bottom) / 2, z: depth / 2 },
        },
        surface,
      },
    ],
  };
};

interface Piece {
  from: number;
  to: number;
  side: Side;
  surface: Surface;
}
/** One solid piece that has the same cross-section all along a stretch of the wall line. */
const solid = (line: ParkLine, { from, to, side, surface }: Piece): Part => {
  // Written down along its own length: how near a ball is can then be told closely.
  const deepest = Math.max(...side.map(([out]) => out));
  const [ax, az] = line.at(from, deepest);
  const [bx, bz] = line.at(to, deepest);
  const length = hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / length, (bz - az) / length];
  const points = [from, to].flatMap((u) =>
    side.map(([out, up]): Vector => {
      const [x, z] = line.at(u, out);
      const [dx, dz] = [x - ax, z - az];
      return { x: dx * ux + dz * uz, y: up, z: dz * ux - dx * uz };
    }),
  );
  return {
    shape: { kind: "hull", points },
    pose: { position: { x: ax, y: 0, z: az }, turn: along(ux, uz) },
    surface,
  };
};

interface Stretch {
  kind: ParkKind;
  /** Which one, for its name. */
  of: string;
  from: number;
  to: number;
}
interface Upright {
  height: number | ((u: number) => number);
  out?: number;
  bottom?: number;
  depth?: number;
  surface?: Surface;
  /** Metres that a straight piece may be away from the curve. Fewer shapes make a faster game. */
  within?: number;
}
/** For what stands on the field, and for what is behind it. */
const [NEAR, FAR] = [0.04, 0.07];
/** Rows of seats are steps, so a slope over them is only this near anyway. */
const ROUGHLY = 0.4;

/** Everything that is built along the wall line of one park. */
const builder = (line: ParkLine, padding: Surface) => ({
  padding,
  /** An upright wall, on straight pieces of the line. */
  upright: (
    { kind, of, from, to }: Stretch,
    { height, out = 0, bottom, depth = THICK, surface = padding, within = NEAR }: Upright,
  ): Thing[] => {
    const ends = straights(line, { from, to }, { out, within });
    return ends.slice(1).flatMap((end, i) => {
      const start = ends[i]!;
      const [a, b] = [line.at(start, out), line.at(end, out)];
      // A corner takes up some of the line but no ground.
      if (hypot(a[0] - b[0], a[1] - b[1]) < 0.01) return [];
      const top = typeof height === "number" ? height : height((start + end) / 2);
      if (top - (bottom ?? 0) < LOWEST) return [];
      // The line has the field on its right, and a wall has its open side on the left.
      return [wall({ ...name(kind, of, i), from: b, to: a, height: top, bottom, depth, surface })];
    });
  },
  solids: (
    { kind, of, from, to }: Stretch,
    { sides, surface, within }: { sides: readonly Side[]; surface: Surface; within: number },
  ): Thing[] => {
    const deepest = Math.max(...sides.flat().map(([out]) => out));
    const ends = straights(line, { from, to }, { out: deepest, within });
    return ends.slice(1).map((end, i) => ({
      ...name(kind, of, i),
      parts: sides.map((side) => solid(line, { from: ends[i]!, to: end, side, surface })),
    }));
  },
});
type Builder = ReturnType<typeof builder>;

const pole = (line: ParkLine, of: "right" | "left"): Thing => {
  const side = of === "right" ? 1 : -1;
  const [x, z] = line.at(line.fenceAt(side * 45), 0);
  const { from, to, wide } = POLE_SCREEN;
  const [ux, uz] = [-side * Math.SQRT1_2, -Math.SQRT1_2];
  const { top, radius } = POLE;
  return {
    ...name("pole", of, 0),
    parts: [
      {
        shape: { kind: "capsule", from: { x, y: 0, z }, to: { x, y: top - radius, z }, radius },
        surface: STEEL,
      },
      {
        shape: { kind: "box", half: { x: wide / 2, y: (to - from) / 2, z: 0.025 } },
        pose: {
          position: { x: x + (ux * wide) / 2, y: (from + to) / 2, z: z + (uz * wide) / 2 },
          turn: along(ux, uz),
        },
        surface: STEEL,
      },
    ],
  };
};

const dugout = (line: ParkLine, b: Builder, { of, from, to }: Omit<Stretch, "kind">): Thing[] => {
  const { front, back, roof } = DUGOUT;
  const end: Side = [
    [front - 0.35, 0],
    [front - 0.35, roof],
    [back + 1, roof],
    [back + 1, 0],
  ];
  const wallAt = (i: number, a: number, z: number): Thing => ({
    ...name("dugout", `${of} end`, i),
    parts: [solid(line, { from: a, to: z, side: end, surface: CONCRETE })],
  });
  const posts = Array.from({ length: RAIL.posts }, (_, i): Part => {
    const u = from + 0.4 + ((to - from - 0.8) * i) / (RAIL.posts - 1);
    const [x, z] = line.at(u, front - 0.1);
    return {
      shape: { kind: "capsule", from: { x, y: 0, z }, to: { x, y: roof, z }, radius: 0.06 },
      surface: STEEL,
    };
  });
  return [
    ...b.upright(
      { kind: "rail", of, from: from + RAIL.door, to: to - RAIL.door },
      { out: front - RAIL.thick / 2, height: RAIL.height, depth: RAIL.thick, surface: CHAIN_LINK },
    ),
    { ...name("rail", `${of} posts`, 0), parts: posts },
    ...b.upright({ kind: "dugout", of, from, to }, { out: back, height: roof }),
    wallAt(0, from - 0.12, from),
    wallAt(1, to, to + 0.12),
    ...b.solids({ kind: "roof", of, from, to }, { sides: [ROOF], surface: STEEL, within: NEAR }),
  ];
};

const bullpen = (line: ParkLine, b: Builder, { of, from, to }: Omit<Stretch, "kind">): Thing[] => {
  const { depth, back, side } = PEN;
  const end: Side = [
    [THICK, 0],
    [THICK, side],
    [depth, side],
    [depth, 0],
  ];
  return [
    ...b.upright({ kind: "wall", of: `${of} bullpen`, from, to }, { out: depth, height: back, surface: CONCRETE, within: FAR }), // prettier-ignore
    ...([from, to] as const).map(
      (u, i): Thing => ({
        ...name("wall", `${of} bullpen end`, i),
        parts: [solid(line, { from: u - 0.03, to: u + 0.03, side: end, surface: b.padding })],
      }),
    ),
  ];
};

/** The seats, in the order that they are drawn in. */
const seats = (line: ParkLine, b: Builder, dugouts: readonly (readonly [number, number])[]) => {
  const { fenceAt, length } = line;
  const corner = fenceAt(45) + 9;
  const block = (of: string, [from, to]: readonly [number, number], sides: Side[]) =>
    b.solids({ kind: "seats", of, from, to }, { sides, surface: STANDS, within: ROUGHLY });
  const byAngle = (of: string, [a, z]: readonly [number, number], tier: Tier, leftRows = tier) => [
    ...block(`${of} right`, [fenceAt(degrees(a)), fenceAt(degrees(z))], rowsAs(tier)),
    ...block(`${of} left`, [fenceAt(degrees(-z)), fenceAt(degrees(-a))], rowsAs(leftRows)),
  ];
  const [right, left] = [dugouts[0]!, dugouts[1]!];
  const cornerSeats = rowsAs(bleacher(1.2, 2.5, 20));
  return [
    ...block("lower right", [corner, right[0]], rowsAs(LOWER)),
    ...block("over right dugout", right, rowsAs(LOWER, FIRST_OVER_DUGOUT)),
    ...block("behind the plate", [right[1], left[0]], rowsAs(LOWER)),
    ...block("over left dugout", left, rowsAs(LOWER, FIRST_OVER_DUGOUT)),
    ...block("lower left", [left[1], length - corner], rowsAs(LOWER)),
    ...b.upright(
      { kind: "seats", of: "club", from: corner, to: length - corner },
      { out: CLUB.out, bottom: CLUB.from, height: CLUB.to, surface: CONCRETE, within: ROUGHLY },
    ),
    ...block("upper", [corner + 6, length - corner - 6], rowsAs(UPPER)),
    ...b.solids(
      { kind: "roof", of: "canopy", from: corner + 6, to: length - corner - 6 },
      { sides: [CANOPY], surface: STEEL, within: ROUGHLY },
    ),
    ...block("corner right", [fenceAt(degrees(0.67)), corner], cornerSeats),
    ...block("corner left", [length - corner, fenceAt(degrees(-0.67))], cornerSeats),
    ...byAngle("alley", [0.43, 0.67], bleacher(10.2, 3.6, 13)),
    ...byAngle("center", [0.2, 0.43], bleacher(3.4, 3.1, 17), bleacher(3.4, 3.1, 15)),
    ...block("porch", [fenceAt(degrees(0.45)), fenceAt(degrees(0.76))], rowsAs(PORCH)),
  ];
};

const bigScreen = (line: ParkLine): Thing => {
  const { at, out, half, low, high } = BOARD;
  const [x, z] = line.at(line.fenceAt(at), out);
  const far = hypot(x, z);
  const [ux, uz] = [-z / far, x / far];
  return wall({
    ...name("board", "big screen", 0),
    from: [x + ux * half, z + uz * half],
    to: [x - ux * half, z - uz * half],
    bottom: low,
    height: high,
    depth: 1.6,
    surface: STEEL,
  });
};

const build = (park?: Ballpark): Thing[] => {
  const line = parkLine(park);
  const { fenceAt, length, corners } = line;
  const b = builder(line, surfaceOf(park?.wall ?? WALL));
  /** As high as the engine says, a little in front of the wall. */
  const height = (u: number) => wallHeight(line.at(u, -0.001), park);
  const [rightPole, leftPole] = [fenceAt(45), fenceAt(-45)];
  // The high wall ends at the first corner behind each pole, where the side wall begins.
  const cornerFrom = (u: number, step: 1 | -1) => {
    let i = corners.findIndex((corner) => Math.abs(corner.u - u) < 1e-6);
    do i += step;
    while (hypot(corners[i]!.x - corners[i - step]!.x, corners[i]!.z - corners[i - step]!.z) < 1);
    return corners[i]!.u;
  };
  const [rightEnd, leftEnd] = [cornerFrom(rightPole, 1), cornerFrom(leftPole, -1)];
  const dugouts = ([1, -1] as const).map((side) => {
    // The corner of the wall that is nearest to the middle of the dugout.
    const [x, z] = [side * (DUGOUT.up + 18.5) * Math.SQRT1_2, (18.5 - DUGOUT.up) * Math.SQRT1_2];
    const middle = corners.reduce((a, c) =>
      hypot(c.x - x, c.z - z) < hypot(a.x - x, a.z - z) ? c : a,
    ).u;
    return [middle - DUGOUT.half, middle + DUGOUT.half] as const;
  });
  const [right, left] = [dugouts[0]!, dugouts[1]!];
  const pens = {
    right: { of: "right", from: fenceAt(PEN.from), to: fenceAt(PEN.to) },
    left: { of: "left", from: fenceAt(-PEN.to), to: fenceAt(-PEN.from) },
  };
  const fence = (of: string, from: number, to: number) =>
    b.upright({ kind: "wall", of, from, to }, { height });
  const penFence = ({ of, from, to }: Omit<Stretch, "kind">) => [
    ...b.upright(
      { kind: "wall", of: `${of} pen padding`, from, to },
      { height: (u) => Math.min(height(u), PEN.padding) },
    ),
    ...b.upright(
      { kind: "wall", of: `${of} pen chain link`, from, to },
      { height, bottom: PEN.padding, depth: 0.07, surface: CHAIN_LINK },
    ),
  ];
  const low = (kind: ParkKind, of: string, from: number, to: number) =>
    b.upright({ kind, of, from, to }, { height: RAIL_HEIGHT });
  const net = (of: string, [from, to]: readonly [number, number], bottom = RAIL_HEIGHT) =>
    b.upright(
      { kind: "net", of, from, to },
      { out: NET.out, bottom, height: NET.top, depth: NET.thick, surface: NETTING },
    );
  /** On top of the roof, so that it doesn't hang down into the dugout. */
  const onRoof = DUGOUT.roof + 0.36;
  const [eyeFrom, eyeTo] = [fenceAt(-EYE.half) - length, fenceAt(EYE.half)];
  return [
    ...fence("center right", 0, pens.right.from),
    ...penFence(pens.right),
    ...fence("right", pens.right.to, rightPole),
    ...fence("right corner", rightPole, rightEnd),
    ...low("wall", "right side", rightEnd, right[0]),
    ...low("backstop", "wall", right[1], left[0]),
    ...low("wall", "left side", left[1], leftEnd),
    ...fence("left corner", leftEnd, leftPole),
    ...fence("left", leftPole, pens.left.from),
    ...penFence(pens.left),
    ...fence("center left", pens.left.to, length),
    pole(line, "right"),
    pole(line, "left"),
    ...net("right", [right[0] - NET.beyond, right[0]]),
    ...net("right dugout", right, onRoof),
    ...net("behind the plate", [right[1], left[0]]),
    ...net("left dugout", left, onRoof),
    ...net("left", [left[1], left[1] + NET.beyond]),
    ...dugout(line, b, { of: "right", from: right[0], to: right[1] }),
    ...dugout(line, b, { of: "left", from: left[0], to: left[1] }),
    ...bullpen(line, b, pens.right),
    ...bullpen(line, b, pens.left),
    ...b.solids({ kind: "hill", of: "center", from: eyeFrom, to: eyeTo }, { sides: [HILL], surface: GRASSY, within: FAR }), // prettier-ignore
    ...b.upright(
      { kind: "darkWall", of: "center", from: eyeFrom, to: eyeTo },
      { out: EYE.out, height: EYE.top, surface: CONCRETE, within: FAR },
    ),
    ...seats(line, b, dugouts),
    bigScreen(line),
  ];
};

const standard = build();
const others = new WeakMap<Ballpark, readonly Thing[]>();

/**
 * Everything in the park that a ball can strike, always in the same order. The ground isn't in it.
 * Light towers, thin railings and the posts of the net are left out: a ball that gets to them has
 * long been out of play.
 */
export const parkThings = (park?: Ballpark): readonly Thing[] => {
  if (!park?.fence && !park?.wall) return standard;
  let things = others.get(park);
  if (!things) others.set(park, (things = build(park)));
  return things;
};
