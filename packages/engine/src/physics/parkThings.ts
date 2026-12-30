import type { Ballpark, CrossSection, ParkLayout, Tier } from "../contract";
import { hypot } from "../math";
import type { Vector } from "./batPhysics";
import { surfaceOf, WALL } from "./environment";
import { layoutOf, wallHeight } from "./park";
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

const THICK = 0.34;
/** Metres: nothing that is lower than this is worth a shape. */
const LOWEST = 0.02;
/** What a park is made of. */
type Materials = Record<keyof ParkLayout["materials"] | "padding", Surface>;
const materialsOf = (park: Ballpark | undefined, layout: ParkLayout): Materials => {
  const { steel, concrete, stands, hill, chainLink, netting } = layout.materials;
  return {
    padding: surfaceOf(park?.wall ?? WALL),
    steel: surfaceOf(steel),
    concrete: surfaceOf(concrete),
    stands: surfaceOf(stands),
    hill: surfaceOf(hill),
    chainLink: surfaceOf(chainLink),
    netting: surfaceOf(netting),
  };
};

/** The slab over a dugout reaches farther than the room under it. */
const LEDGE = { ahead: 0.35, behind: 1, thick: 0.32, slopes: 0.12 };
const roofOf = ({ ahead, back, roof }: ParkLayout["dugouts"]): CrossSection => [
  [-ahead - LEDGE.ahead, roof],
  [-ahead - LEDGE.ahead, roof + LEDGE.thick],
  [back + LEDGE.behind, roof + LEDGE.thick + LEDGE.slopes],
  [back + LEDGE.behind, roof],
];

/** How far the wall behind a deck rises above its last row. */
const BEHIND = 1.15;

/** Rows as one sloping block. The slope steepens toward the back, so a deep deck takes two. */
const rowsAs = (tier: Tier, first = 0): CrossSection[] => {
  const { start, base, rows, tread, rise, growth, deck } = tier;
  const nosing = (row: number): readonly [number, number] => [
    start + row * tread,
    base + row * rise + (growth * row * (row - 1)) / 2,
  ];
  const middle = Math.round((first + rows) / 2);
  const end = start + rows * tread;
  const behind = nosing(rows - 1)[1] + BEHIND;
  const cuts = rows > 20 ? [first, middle, rows] : [first, rows];
  const blocks = cuts.slice(1).map((to, i): CrossSection => {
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
  side: CrossSection;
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
const builder = (line: ParkLine, materials: Materials) => ({
  materials,
  /** An upright wall, on straight pieces of the line. */
  upright: (
    { kind, of, from, to }: Stretch,
    { height, out = 0, bottom, depth = THICK, surface, within = NEAR }: Upright,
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
      return [
        wall({
          ...name(kind, of, i),
          from: b,
          to: a,
          height: top,
          bottom,
          depth,
          surface: surface ?? materials.padding,
        }),
      ];
    });
  },
  solids: (
    { kind, of, from, to }: Stretch,
    {
      sides,
      surface,
      within,
    }: { sides: readonly CrossSection[]; surface: Surface; within: number },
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

const pole = (
  line: ParkLine,
  of: "right" | "left",
  { poles, steel }: { poles: ParkLayout["poles"]; steel: Surface },
): Thing => {
  const side = of === "right" ? 1 : -1;
  const [x, z] = line.at(line.fenceAt(side * 45), 0);
  const { top, radius, screen } = poles;
  const { from, to, wide } = screen;
  const [ux, uz] = [-side * Math.SQRT1_2, -Math.SQRT1_2];
  return {
    ...name("pole", of, 0),
    parts: [
      {
        shape: { kind: "capsule", from: { x, y: 0, z }, to: { x, y: top - radius, z }, radius },
        surface: steel,
      },
      {
        shape: { kind: "box", half: { x: wide / 2, y: (to - from) / 2, z: 0.025 } },
        pose: {
          position: { x: x + (ux * wide) / 2, y: (from + to) / 2, z: z + (uz * wide) / 2 },
          turn: along(ux, uz),
        },
        surface: steel,
      },
    ],
  };
};

const dugout = (
  line: ParkLine,
  b: Builder,
  { of, from, to, shape }: Omit<Stretch, "kind"> & { shape: ParkLayout["dugouts"] },
): Thing[] => {
  const { ahead, back, roof, rail } = shape;
  const front = -ahead;
  const { steel, concrete, chainLink } = b.materials;
  const end: CrossSection = [
    [front - LEDGE.ahead, 0],
    [front - LEDGE.ahead, roof],
    [back + LEDGE.behind, roof],
    [back + LEDGE.behind, 0],
  ];
  const wallAt = (i: number, a: number, z: number): Thing => ({
    ...name("dugout", `${of} end`, i),
    parts: [solid(line, { from: a, to: z, side: end, surface: concrete })],
  });
  const posts = Array.from({ length: rail.posts }, (_, i): Part => {
    const u = from + 0.4 + ((to - from - 0.8) * i) / (rail.posts - 1);
    const [x, z] = line.at(u, front - 0.1);
    return {
      shape: { kind: "capsule", from: { x, y: 0, z }, to: { x, y: roof, z }, radius: 0.06 },
      surface: steel,
    };
  });
  return [
    ...b.upright(
      { kind: "rail", of, from: from + rail.door, to: to - rail.door },
      { out: front - rail.thick / 2, height: rail.height, depth: rail.thick, surface: chainLink },
    ),
    { ...name("rail", `${of} posts`, 0), parts: posts },
    ...b.upright({ kind: "dugout", of, from, to }, { out: back, height: roof }),
    wallAt(0, from - 0.12, from),
    wallAt(1, to, to + 0.12),
    ...b.solids(
      { kind: "roof", of, from, to },
      { sides: [roofOf(shape)], surface: steel, within: NEAR },
    ),
  ];
};

const bullpen = (
  line: ParkLine,
  b: Builder,
  { of, from, to, shape }: Omit<Stretch, "kind"> & { shape: NonNullable<ParkLayout["pens"]> },
): Thing[] => {
  const { depth, back, side } = shape;
  const end: CrossSection = [
    [THICK, 0],
    [THICK, side],
    [depth, side],
    [depth, 0],
  ];
  return [
    ...b.upright({ kind: "wall", of: `${of} bullpen`, from, to }, { out: depth, height: back, surface: b.materials.concrete, within: FAR }), // prettier-ignore
    ...([from, to] as const).map(
      (u, i): Thing => ({
        ...name("wall", `${of} bullpen end`, i),
        parts: [
          solid(line, { from: u - 0.03, to: u + 0.03, side: end, surface: b.materials.padding }),
        ],
      }),
    ),
  ];
};

type Span = readonly [from: number, to: number];

/** The seats, in the order that they are drawn in. */
const seats = (
  line: ParkLine,
  b: Builder,
  { stands, dugouts }: { stands: ParkLayout["stands"]; dugouts: readonly [Span, Span] },
): Thing[] => {
  const { fenceAt } = line;
  const { past, lower, overDugout, club, upper, corners, alleys, center, porch } = stands;
  const { stands: surface, concrete, steel } = b.materials;
  const [first, last] = [fenceAt(45) + past, fenceAt(-45) - past];
  const block = (of: string, [from, to]: Span, sides: CrossSection[]) =>
    b.solids({ kind: "seats", of, from, to }, { sides, surface, within: ROUGHLY });
  const byAngle = (of: string, blocks: ParkLayout["stands"]["alleys"]) => {
    if (!blocks) return [];
    const { from, to, right, left } = blocks;
    return [
      ...(right ? block(`${of} right`, [fenceAt(from), fenceAt(to)], rowsAs(right)) : []),
      ...(left ? block(`${of} left`, [fenceAt(-to), fenceAt(-from)], rowsAs(left)) : []),
    ];
  };
  const [right, left] = dugouts;
  const deck = upper && ([first + upper.after, last - upper.after] as const);
  return [
    ...block("lower right", [first, right[0]], rowsAs(lower)),
    ...block("over right dugout", right, rowsAs(lower, overDugout)),
    ...block("behind the plate", [right[1], left[0]], rowsAs(lower)),
    ...block("over left dugout", left, rowsAs(lower, overDugout)),
    ...block("lower left", [left[1], last], rowsAs(lower)),
    ...(club
      ? b.upright(
          { kind: "seats", of: "club", from: first, to: last },
          { out: club.out, bottom: club.from, height: club.to, surface: concrete, within: ROUGHLY },
        )
      : []),
    ...(deck ? block("upper", deck, rowsAs(upper.tier)) : []),
    ...(deck && upper.canopy
      ? b.solids(
          { kind: "roof", of: "canopy", from: deck[0], to: deck[1] },
          { sides: [upper.canopy], surface: steel, within: ROUGHLY },
        )
      : []),
    ...(corners
      ? [
          ...block("corner right", [fenceAt(corners.from), first], rowsAs(corners.tier)),
          ...block("corner left", [last, fenceAt(-corners.from)], rowsAs(corners.tier)),
        ]
      : []),
    ...byAngle("alley", alleys),
    ...byAngle("center", center),
    ...(porch ? block("porch", [fenceAt(porch.from), fenceAt(porch.to)], rowsAs(porch.tier)) : []),
  ];
};

const bigScreen = (
  line: ParkLine,
  { at, out, half, low, high }: NonNullable<ParkLayout["screen"]>,
  surface: Surface,
): Thing => {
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
    surface,
  });
};

/** The end of the high wall, at the first corner behind a pole, where the side wall begins. */
const highEnd = ({ corners }: ParkLine, pole: number, step: 1 | -1): number => {
  let i = corners.findIndex((corner) => Math.abs(corner.u - pole) < 1e-6);
  do i += step;
  while (hypot(corners[i]!.x - corners[i - step]!.x, corners[i]!.z - corners[i - step]!.z) < 1);
  return corners[i]!.u;
};

/** How far outside the foul line the side wall is, so many metres up it. */
const outAt = (sides: ParkLayout["sides"]["right"], up: number): number => {
  const next = Math.max(1, sides.findIndex(([far]) => far <= up)); // prettier-ignore
  const [[far, wide], [near, wider]] = [sides[next - 1]!, sides[next]!];
  return wider + ((up - near) / (far - near)) * (wide - wider);
};

/** The place on the wall line that is nearest to a spot. */
const nearestOn = ({ corners }: ParkLine, x: number, z: number): number => {
  let [best, near] = [corners[0]!.u, Infinity];
  corners.slice(1).forEach((b, i) => {
    const a = corners[i]!;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const size = dx * dx + dz * dz;
    const t = size && Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / size));
    const away = hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (away < near - 1e-9) [best, near] = [a.u + (b.u - a.u) * t, away];
  });
  return best;
};

/** The dugout beside first base, or the one beside third. */
const dugoutAt = (line: ParkLine, { sides, dugouts }: ParkLayout, side: 1 | -1): Span => {
  const { up, half } = dugouts;
  const out = outAt(side > 0 ? sides.right : sides.left, up);
  const [x, z] = [side * (up + out) * Math.SQRT1_2, (out - up) * Math.SQRT1_2];
  const middle = nearestOn(line, x, z);
  return [middle - half, middle + half];
};

const build = (park?: Ballpark): Thing[] => {
  const layout = layoutOf(park);
  const { railHeight, poles, net, pens, batterEye, screen, stands } = layout;
  const line = parkLine(park);
  const { fenceAt, length } = line;
  const materials = materialsOf(park, layout);
  const { steel, concrete, chainLink, netting, hill } = materials;
  const b = builder(line, materials);
  /** As high as the engine says, a little in front of the wall. */
  const height = (u: number) => wallHeight(line.at(u, -0.001), park);
  const [rightPole, leftPole] = [fenceAt(45), fenceAt(-45)];
  const [rightEnd, leftEnd] = [highEnd(line, rightPole, 1), highEnd(line, leftPole, -1)];
  const dugouts = [dugoutAt(line, layout, 1), dugoutAt(line, layout, -1)] as const;
  const [right, left] = dugouts;
  const penRight = pens?.right && { of: "right", from: fenceAt(pens.right.from), to: fenceAt(pens.right.to), shape: pens }; // prettier-ignore
  const penLeft = pens?.left && { of: "left", from: fenceAt(-pens.left.to), to: fenceAt(-pens.left.from), shape: pens }; // prettier-ignore
  const fence = (of: string, from: number, to: number) =>
    b.upright({ kind: "wall", of, from, to }, { height });
  const penFence = ({ of, from, to, shape }: NonNullable<typeof penRight>) => [
    ...b.upright(
      { kind: "wall", of: `${of} pen padding`, from, to },
      { height: (u) => Math.min(height(u), shape.padding) },
    ),
    ...b.upright(
      { kind: "wall", of: `${of} pen chain link`, from, to },
      { height, bottom: shape.padding, depth: 0.07, surface: chainLink },
    ),
  ];
  const low = (kind: ParkKind, of: string, from: number, to: number) =>
    b.upright({ kind, of, from, to }, { height: railHeight });
  const netAt = (of: string, [from, to]: Span, bottom = railHeight) =>
    net
      ? b.upright(
          { kind: "net", of, from, to },
          { out: net.out, bottom, height: net.top, depth: net.thick, surface: netting },
        )
      : [];
  const beyond = net?.beyond ?? 0;
  /** On top of the roof, so that it doesn't hang down into the dugout. */
  const onRoof = layout.dugouts.roof + LEDGE.thick + 0.04;
  const eye = batterEye && {
    ...batterEye,
    from: fenceAt(-batterEye.half) - length,
    to: fenceAt(batterEye.half),
  };
  return [
    ...(penRight
      ? [
          ...fence("center right", 0, penRight.from),
          ...penFence(penRight),
          ...fence("right", penRight.to, rightPole),
        ]
      : fence("right", 0, rightPole)),
    ...fence("right corner", rightPole, rightEnd),
    ...low("wall", "right side", rightEnd, right[0]),
    ...low("backstop", "wall", right[1], left[0]),
    ...low("wall", "left side", left[1], leftEnd),
    ...fence("left corner", leftEnd, leftPole),
    ...(penLeft
      ? [
          ...fence("left", leftPole, penLeft.from),
          ...penFence(penLeft),
          ...fence("center left", penLeft.to, length),
        ]
      : fence("left", leftPole, length)),
    pole(line, "right", { poles, steel }),
    pole(line, "left", { poles, steel }),
    ...netAt("right", [right[0] - beyond, right[0]]),
    ...netAt("right dugout", right, onRoof),
    ...netAt("behind the plate", [right[1], left[0]]),
    ...netAt("left dugout", left, onRoof),
    ...netAt("left", [left[1], left[1] + beyond]),
    ...dugout(line, b, { of: "right", from: right[0], to: right[1], shape: layout.dugouts }),
    ...dugout(line, b, { of: "left", from: left[0], to: left[1], shape: layout.dugouts }),
    ...(penRight ? bullpen(line, b, penRight) : []),
    ...(penLeft ? bullpen(line, b, penLeft) : []),
    ...(eye?.hill
      ? b.solids(
          { kind: "hill", of: "center", from: eye.from, to: eye.to },
          { sides: [eye.hill], surface: hill, within: FAR },
        )
      : []),
    ...(eye
      ? b.upright(
          { kind: "darkWall", of: "center", from: eye.from, to: eye.to },
          { out: eye.out, height: eye.top, surface: concrete, within: FAR },
        )
      : []),
    ...seats(line, b, { stands, dugouts }),
    ...(screen ? [bigScreen(line, screen, steel)] : []),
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
  if (!park?.fence && !park?.wall && !park?.layout) return standard;
  let things = others.get(park);
  if (!things) others.set(park, (things = build(park)));
  return things;
};
