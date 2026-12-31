import { USUAL_HAIR_LENGTH } from "@blipit/league";
import type { Color } from "three";

import { cosmeticFor } from "../../../timeline/cosmetic";
import { smooth } from "./faceZones";
import { type Growing, PAUSE } from "./growing";
import type { Hairdresser } from "./hairdresser";
import { MIDDLE, onScalp, upAt, type Vector, wornAt } from "./hairFall";
import {
  add,
  amount,
  cross,
  deeper,
  ease,
  edgeOf,
  flatOn,
  type HairJob,
  isUnder,
  lit,
  toneOf,
  tuckPaths,
  unit,
} from "./hairRoots";
import { type Chains, curtain, type Hold, holdAt, ON_HEAD } from "./hairSwing";

/** Everything hangs from inside the hat. Helmets reach further down at the sides. */
const UNDER_HAT = 1.745;
const DEGREES = 180 / Math.PI;
/** From here down it can bend, right below the edge of a cap, so that it gets over a collar. */
const BENDS = 1.695;
/** How far under the edge of a hat, in metres, hair starts to move, and moves as without one. */
const LETS_GO = [0.03, 0.08] as const;
const lowestOf = (length: number): number => 1.665 - 0.15 * length;

const LOOSE = { air: 1.3, rub: 10, bend: 110, shape: [240, 40], sags: 1.1, lifts: 1.5 } as const;
const HEAVY = { air: 0.7, rub: 11, bend: 240, shape: [260, 50], sags: 0.8, lifts: 1.5 } as const;
const TIED = { air: 1.6, rub: 8, bend: 130, shape: [150, 10], sags: 1, lifts: 1.5 } as const;

/** How far around, in degrees from the back, loose hair hangs: up to the ears. */
const SIDE = 84;
/** How low the edge of a hat is at each place around the head. */
const edgeUnder = (hat: HairJob["hat"]) => {
  const edges = new Map<number, number>();
  return (around: number): number => {
    if (!hat) return Infinity;
    const slot = Math.round(around / 3) * 3;
    const edge = edges.get(slot) ?? edgeOf(hat, slot);
    edges.set(slot, edge);
    return edge;
  };
};
/** How far inside the edge of a hat a hair is still held in, in metres. */
const IN_RIM = 0.004;
/**
 * Hair in few pieces has one of its ends right inside the edge of a hat, or a piece that starts
 * further in would cut through the shell. Where each end is along the hair, from 0 to 1.
 */
const endingAt = (edge: number, end: number, pieces: number) => {
  const rim = Math.min(0.8, Math.max(0, (UNDER_HAT - edge - IN_RIM) / (UNDER_HAT - end)));
  return (t: number): number =>
    t * pieces < 1 ? rim * t * pieces : rim + ((1 - rim) * (t * pieces - 1)) / (pieces - 1);
};
/** What hanging hair at a place goes along with: the chains beside it, or the head above them. */
const hung = (chains: Chains, hat: HairJob["hat"], edge = edgeUnder(hat)) => {
  const { links, around: first } = chains.chains[0];
  const [last, top, end] = [links.length - 1, links[0][1], links[links.length - 1][1]];
  /** `along` is where in the hair around it a hair hangs, if that isn't where it comes out. */
  return (around: number, y: number, along = around): Hold => {
    // A helmet reaches further down than a cap. Hair that swung inside it would cross its shell.
    const below = Math.min(top, edge(around)) - y;
    if (below <= 0) return [[ON_HEAD], [1]];
    const down = (last * (top - y)) / (top - end);
    return holdAt(chains, (along - first!) / 36, down * (hat ? smooth(...LETS_GO, below) : 1));
  };
};

/** How far around the head a place is, from 0 to 360 degrees. */
const aroundOf = (at: Vector): number =>
  (Math.atan2(at[0], at[2] - MIDDLE[2]) * DEGREES + 360) % 360;

/** The share of a hair that lies on a head without a hat, for one from the crown. */
const ON_TOP = 0.42;
/** How far forward hair that is combed back may start, before it is past the hairline. */
const FRONT = 0.62;
/** A direction from the middle of the skull. */
const towards = (around: number, up: number): Vector => {
  const [a, u] = [around / DEGREES, up / DEGREES];
  return [Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u)];
};
/**
 * Where hair is that hangs down to `end`: from inside a hat, or else from the scalp. Without a hat it
 * is combed back from `ahead`, 1 at the hairline and 0 at the crown, and falls from the widest place
 * of the head.
 */
const fallsFrom = (
  hat: HairJob["hat"],
  hangAt: (around: number, y: number, out: number) => Vector,
) => {
  const falling = (around: number, end: number, down: number, out: number) =>
    hangAt(around, UNDER_HAT + (end - UNDER_HAT) * down, out);
  if (hat) return falling;
  return (around: number, end: number, down: number, out: number, ahead = 0.1): Vector => {
    const across = Math.sin(around / DEGREES);
    const front = ahead * FRONT * (1 - 0.5 * Math.abs(across));
    const root: Vector = [0.65 * across, 0, front];
    root[1] = Math.sqrt(1 - root[0] ** 2 - front ** 2);
    const edge = towards(around, upAt(around, UNDER_HAT));
    const apart = Math.acos(root[0] * edge[0] + root[1] * edge[1] + root[2] * edge[2]);
    const lies = Math.min(0.75, (ON_TOP * apart) / 1.7);
    if (down >= lies) return falling(around, end, (down - lies) / (1 - lies), out);
    const t = down / lies;
    const [x, y, z] = add(
      root.map((k) => k * Math.sin((1 - t) * apart)) as Vector,
      edge,
      Math.sin(t * apart),
    );
    return onScalp(Math.atan2(x, z) * DEGREES, Math.atan2(y, Math.hypot(x, z)) * DEGREES, out);
  };
};

/** Hair that hangs down behind the ears and over the neck. */
export function* hangLoose(
  hair: Hairdresser,
  job: HairJob,
  color: Color,
  wavy: boolean,
): Growing<Chains> {
  const { features, level, hat, shirt } = job;
  const { hairLength = USUAL_HAIR_LENGTH } = features;
  const random = cosmeticFor(`loose:${wavy}`);
  const lowest = lowestOf(hairLength);
  const hangAt = shirt.hangAt.bind(shirt);
  const place = fallsFrom(hat, hangAt);
  const chains = curtain({ from: BENDS, to: lowest, out: 0.008 }, LOOSE, hangAt);
  const edge = edgeUnder(hat);
  const holdOf = hung(chains, hat, edge);
  const thick = (wavy ? 0.024 : 0.013) * (0.6 + 0.4 * hairLength);
  const looseness = wavy ? 0.7 : 0.25;
  /** Shorter toward the front. */
  const endAt = (side: number) => lowest + 0.01 * side + 0.045 * side ** 5;
  /** On top of the head it lies flat, as it does just after a hat came off. */
  const [flat, full] = hat ? [0, 0.35] : [0.15, 0.65];
  const puff = (down: number) => smooth(flat, full, down) * (1 - 0.35 * smooth(0.75, 1, down));

  // Solid hair inside, so that the neck never shows between the single ones.
  const [columns, rows] = {
    near: [22, hat ? 8 : 13],
    mid: [16, hat ? 6 : 9],
    far: [12, hat ? 5 : 7],
  }[level];
  for (const sheet of level === "far" ? [0.6] : [0.05, 0.35]) {
    const paths: Vector[][] = [];
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) {
        const across = ((column / columns) * 2 - 1) * (level === "far" ? 1 : 0.95);
        const end = endAt(Math.abs(across)) + (level === "far" ? 0 : 0.022);
        const down = row / rows;
        paths.push([place(180 + across * SIDE, end, down, 0.003 + thick * sheet * puff(down))]);
      }
    tuckPaths(paths, deeper(hat), looseness);
    const holds = paths.map(([[, y]], i) =>
      holdOf(180 + (((i % (columns + 1)) / columns) * 2 - 1) * SIDE, y),
    );
    const first = paths.map(([at], i) => {
      const angle = Math.atan2(at[0], at[2]);
      const light = (level === "far" ? 0.75 : 0.5) * (0.8 + 0.3 * Math.sin((i % (columns + 1)) * 2.1)); // prettier-ignore
      return hair.corner(at, lit([Math.sin(angle), 0, Math.cos(angle)]), [0, -1, 0], color, light, holds[i]); // prettier-ignore
    })[0];
    grid(hair, first, columns, rows);
  }

  const { share, wider } = amount(job);
  // Hair falls in locks, whose hairs come together at the ends.
  const locks = Math.round((wavy ? 70 : 54) * Math.sqrt(share));
  const each = locks && Math.round(((wavy ? 560 : 1200) * share) / locks);
  const steps = (level === "near" ? (wavy ? 20 : 11) : wavy ? 9 : 4) + (hat ? 0 : 4);
  const few = hat && steps < 8;
  for (let lock = 0; lock < locks; lock++) {
    yield;
    const middle = (((lock + random.next()) / locks) * 2 - 1) * 0.94 * SIDE;
    const depth = random.next() ** 0.6;
    // Those on top start further ahead, and lie over the others.
    const ahead = hat ? 0 : 1.05 * vary(lock) - 0.05;
    const ends = random.range(-0.012, 0.014);
    const [phase, turns, curl] = [random.range(0, 6.3), random.range(26, 44), random.range(0.6, 1.3)]; // prettier-ignore
    const [drift, sweep] = [random.range(-5, 5), random.range(0, 6.3)];
    const tone = toneOf(color, random, 0.16);
    const made = Array.from({ length: each }, () => {
      const [aside, out] = [random.range(-1, 1), random.range(-1, 1)];
      const [stray, short] = [random.next() ** 6, random.next() ** 3 * 0.03];
      const end = endAt(Math.min(1, Math.abs(middle) / SIDE)) + ends + short;
      const own = phase + aside * 0.5;
      const along = few ? endingAt(edge(180 + middle), end, steps) : (t: number) => t;
      return Array.from({ length: steps + 1 }, (_, i): Vector => {
        const down = along(i / steps);
        const y = UNDER_HAT + (end - UNDER_HAT) * down;
        const spread = (wavy ? 4.5 : 5.5) * (1 - 0.6 * smooth(0.2, 1, down)) + 5 * stray;
        // A hat presses curls flat, down to a little under its edge.
        const free = hat ? smooth(0, 0.03, edge(180 + middle) - y) : 1;
        const helix = wavy ? 0.007 * curl * smooth(0, 0.3, down) * free : 0;
        const angle = y * turns * 4 + own;
        const around =
          180 + middle + drift * down * Math.sin(sweep + down * 2) + aside * spread + (helix * Math.sin(angle)) * 600; // prettier-ignore
        const lift =
          0.004 +
          thick * depth * puff(down) * (0.4 + 0.6 * free) +
          (hat ? 0.0035 : 0.002) * out * (1 - 0.5 * down);
        return place(
          around,
          end,
          down,
          lift +
            helix * Math.cos(angle) +
            0.008 * stray * down +
            0.004 * ahead * smooth(0, 0.15, down),
          ahead - (0.1 * short) / 0.03,
        );
      });
    });
    tuckPaths(made, hat, looseness);
    if (!wavy) ease(made);
    if (few) tuckPaths(made, hat, looseness);
    const holds = made.map((path) => path.map((at) => holdOf(aroundOf(at), at[1], 180 + middle)));
    made.forEach((points, k) => {
      const angle = (180 + middle) / (180 / Math.PI) + random.range(-0.5, 0.5);
      hair.strand({
        points,
        holds: (t) => holds[k][Math.round(t * steps)],
        normal: lit([Math.sin(angle), 0, Math.cos(angle)]),
        color: toneOf(tone, random, 0.2),
        light: [0.5, 0.75 + 0.35 * depth],
        wide: (wavy ? 0.0013 : 0.0011) * wider,
      });
    });
  }
  return chains;
}

const grid = (hair: Hairdresser, first: number, columns: number, rows: number): void => {
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const a = first + row * (columns + 1) + column;
      const b = a + columns + 1;
      hair.triangle(a, b, a + 1);
      hair.triangle(a + 1, b, b + 1);
    }
};

interface Rope {
  /** The middle of the rope from its root, 0, to its tip, 1. */
  path: (t: number) => Vector;
  thick: (t: number) => number;
  /** What it goes along with there, by where that is too. */
  hold: (t: number, at: Vector) => Hold;
  rows: number;
  sides: number;
  color: Color;
  light: (t: number, side: number) => number;
  hat: HairJob["hat"];
  looseness: number;
}
/** A solid bundle of hair. Returns where its middle is, once it is under the hat. */
const rope = (
  hair: Hairdresser,
  { path, thick, hold, rows, sides, color, light, hat, looseness }: Rope,
) => {
  // prettier-ignore
  // Its far side has to fit under the hat, and the rest goes along.
  const planned = Array.from({ length: rows + 1 }, (_, row) => path(row / rows));
  const outside = planned.map((at, row): Vector => {
    const flat = Math.hypot(at[0], at[2] - MIDDLE[2]) || 1;
    const out = (2 * thick(row / rows)) / flat;
    return add(at, [at[0], 0, at[2] - MIDDLE[2]], out);
  });
  const before = outside.map((at): Vector => [...at]);
  tuckPaths([outside], hat, looseness);
  planned.forEach((at, row) => {
    for (let k = 0; k < 3; k++) at[k] += outside[row][k] - before[row][k];
  });
  ease([planned]);
  const tip = planned[rows];
  const far = Math.hypot(tip[0], tip[2] - MIDDLE[2]) || 1;
  /** Sideways from where it hangs, which it never runs along. */
  const sideways: Vector = [(tip[2] - MIDDLE[2]) / far, 0, -tip[0] / far];
  const facing: Vector[] = [];
  const runs: Vector[] = [];
  const rings = planned.map((at, row) => {
    const along = unit(add(planned[Math.min(rows, row + 1)], planned[Math.max(0, row - 1)], -1));
    const across = unit(flatOn(sideways, along));
    const ahead = cross(across, along);
    runs.push(along);
    return Array.from({ length: sides + 1 }, (_, side): Vector => {
      const angle = (side / sides) * Math.PI * 2;
      const n = add(across.map((k) => k * Math.sin(angle)) as Vector, ahead, Math.cos(angle));
      facing.push(n);
      return add(at, n, thick(row / rows));
    });
  });
  let first = -1;
  const middle = rings.map((ring, row) => {
    const t = row / rows;
    let sum: Vector = [0, 0, 0];
    ring.forEach((at, side) => {
      const n = facing[row * (sides + 1) + side];
      const corner = hair.corner(
        at,
        lit(n),
        runs[row],
        color,
        light(t, side),
        hold(t, planned[row]),
      );
      if (first < 0) first = corner;
      if (side > 0) sum = add(sum, at, 1 / sides);
    });
    return sum;
  });
  grid(hair, first, sides, rows);
  return (t: number): Vector => {
    const at = Math.min(rows - 1e-6, Math.max(0, t * rows));
    const row = Math.floor(at);
    return add(middle[row], add(middle[row + 1], middle[row], -1), at - row);
  };
};

const vary = (i: number): number => {
  const n = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return n - Math.floor(n);
};
/** Degrees that ropes, which are thick and swing sideways, hang further back than loose hair. */
const ROPES = 10;
export function* hangDreads(hair: Hairdresser, job: HairJob, color: Color): Growing<Chains> {
  const { features, level, hat, shirt } = job;
  const { hairLength = USUAL_HAIR_LENGTH } = features;
  const random = cosmeticFor("dreads");
  const lowest = lowestOf(hairLength);
  const hangAt = shirt.hangAt.bind(shirt);
  const place = fallsFrom(hat, hangAt);
  const chains = curtain({ from: BENDS, to: lowest, out: 0.014 }, HEAVY, hangAt);
  const edge = edgeUnder(hat);
  const holdOf = hung(chains, hat, edge);
  const [count, rows, sides] = { near: [46, 14, 8], mid: [30, 6, 5], far: [16, 3, 3] }[level];
  const thick = 0.0056 * Math.sqrt(46 / count);
  const { share, wider } = amount(job);
  // Wound and matted hair has little shine left.
  hair.gloss = 0.3;
  const fuzz = Math.round((24 * share * 46) / count);
  for (let i = 0; i < count; i++) {
    yield;
    const side = ((i + 0.5) / count - 0.5) * 2 * (SIDE - ROPES) + random.range(-2.5, 2.5);
    const out = 0.004 + 0.016 * random.next();
    const end = lowest + random.range(-0.01, 0.025);
    const sway = random.range(-4.5, 4.5);
    const phase = random.range(0, 6);
    const tone = toneOf(color, random, 0.15);
    // Roots are all over the scalp, and those from higher up hang over the others.
    const ahead = 1 - 2.2 * vary(i + 0.5);
    const above = hat ? 0 : 0.004 * (1 + ahead);
    const along = hat && level === "mid" ? endingAt(edge(180 + side), end, rows) : (t: number) => t;
    const y = (t: number) => place(180 + side, end, t, 0, ahead)[1];
    const round = (t: number) =>
      thick * (0.86 + 0.14 * Math.sin(t * 24 + phase)) * (1 - 0.55 * smooth(0.88, 1, t));
    const hold = (_: number, at: Vector) => holdOf(aroundOf(at), at[1], 180 + side);
    const middle = rope(hair, {
      // They are thick, so they lie on the shirt with their sides.
      path: (share, t = along(share)) =>
        place(
          180 + side + sway * t,
          end,
          t,
          (out + above) * (hat ? 1 : smooth(0, 0.2, t)) + thick * (1 - smooth(1.58, 1.62, y(t))),
          ahead,
        ),
      thick: round,
      hold,
      rows,
      sides,
      color: tone,
      light: (t, k) => (level === "far" ? 0.8 : 0.62) * (0.82 + 0.3 * vary(k + 7 * Math.round(t * rows) + 31 * i)), // prettier-ignore
      hat,
      looseness: 0.35,
    });
    // Hairs wound around it, some of them loose.
    for (let k = 0; k < fuzz; k++) {
      const from = random.range(0.24, 0.9);
      const [start, winds] = [random.range(0, 6.3), random.range(2, 4) * (random.chance(0.5) ? 1 : -1)]; // prettier-ignore
      const loose = random.next() ** 4 * 0.004;
      const reach = random.range(0.1, 0.16);
      const angleAt = (t: number) => start + winds * t;
      const points = [0, 0.33, 0.67, 1].map((t): Vector => {
        const at = Math.min(1, from + reach * t);
        const off = round(at) * 1.04 + loose * t;
        return add(middle(at), [Math.sin(angleAt(t)) * off, 0, Math.cos(angleAt(t)) * off]);
      });
      hair.strand({
        points,
        holds: (t) => hold(t, middle(Math.min(1, from + reach * t))),
        normal: lit([Math.sin(angleAt(0.5)), 0, Math.cos(angleAt(0.5))]),
        color: toneOf(tone, random),
        light: [0.85, 1.15],
        wide: 0.0011 * wider,
      });
    }
  }
  return chains;
}

/** Hair is tied where a cap ends, or lower, just under the edge of whatever else he wears. */
const tiedAt = (hat: HairJob["hat"]): number => {
  let y = 1.722;
  if (!hat) return y;
  while (y > 1.65 && isUnder(wornAt(180, y, 0), hat)) y -= 0.003;
  // Half as thick as it is.
  return y - 0.011;
};
/** The middle of a ponytail from where it is tied, 0, to its tip, 1, and half its thickness there. */
export const tailOf = ({ features, hat, shirt }: Pick<HairJob, "features" | "hat" | "shirt">) => {
  const { hairLength = USUAL_HAIR_LENGTH } = features;
  const from = tiedAt(hat);
  const start = wornAt(180, from, -0.004);
  /** It stands up a little where it is tied. There is no room for that under a hat. */
  const rise = hat ? 0 : 0.012;
  const length = 0.09 + 0.12 * hairLength;
  const thick = (t: number) =>
    (0.011 + 0.01 * smooth(0.1, 0.45, t)) * (1 - 0.65 * smooth(0.55, 1, t));
  const path = (t: number): Vector => {
    const y = from + rise * Math.sin(Math.min(1, t * 4) * Math.PI) - length * t * t ** 0.2;
    const out = MIDDLE[2] - start[2] + 0.034 * smooth(0, 0.3, t);
    // It starts at the skin, which curves in under the skull, and swings out over neck and shirt.
    const hangs = shirt.fallAt(180, y) + thick(t) + 0.002;
    const back = out + (hangs - out) * smooth(0, 0.35, t);
    return [0, y, MIDDLE[2] - (out + back + Math.hypot(out - back, 0.01 * smooth(0, 0.35, t))) / 2];
  };
  return { path, thick, length };
};
export function* tieTail(hair: Hairdresser, job: HairJob, color: Color): Growing<Chains> {
  const { level } = job;
  const random = cosmeticFor("tail");
  const [rows, sides] = { near: [12, 10], mid: [7, 7], far: [5, 5] }[level];
  const { path, thick, length } = tailOf(job);
  const FIRST = 0.16;
  const chains: Chains = {
    sway: TIED,
    off: 0.014,
    chains: [{ links: [0, 1, 2, 3, 4].map((link) => path(FIRST + ((1 - FIRST) * link) / 4)) }],
  };
  const hold = (t: number): Hold => {
    const [bones, weights] = holdAt(chains, 0, (4 * (t - FIRST)) / (1 - FIRST));
    return [bones.slice(0, 2), weights.slice(0, 2)];
  };
  const inside = level === "far" ? 1 : 0.7;
  const middle = rope(hair, {
    path,
    thick: (t) => thick(t) * inside * (1 - 0.7 * smooth(0.9, 1, t)),
    hold,
    rows,
    sides,
    color,
    light: (t, side) => (level === "far" ? 0.8 : 0.5) * (0.85 + 0.3 * (side % 2)),
    hat: null,
    looseness: 0,
  });
  const { share, wider } = amount(job);
  const steps = level === "near" ? 9 : 5;
  for (let i = 0; i < Math.round(700 * share); i++) {
    if (i % PAUSE === 0) yield;
    const [angle, out] = [random.range(0, 6.3), 0.55 + 0.5 * random.next()];
    const [end, twist] = [1 + 0.1 * random.range(-1, 0.6), random.range(-0.5, 0.5)];
    const stray = random.next() ** 5 * 0.012;
    const at = (t: number): Vector => {
      const a = angle + twist * t;
      const off = thick(Math.min(1, t)) * out + stray * t;
      const n: Vector = [Math.sin(a) * off, 0, Math.cos(a) * off];
      const beyond = Math.max(0, t * end - 1) * length;
      return add(add(middle(Math.min(1, t * end)), n), [0, -beyond, -0.3 * beyond]);
    };
    hair.strand({
      points: Array.from({ length: steps + 1 }, (_, k) => at(k / steps)),
      holds: (t) => hold(Math.min(1, t * end)),
      normal: lit([Math.sin(angle), 0, Math.cos(angle)]),
      color: toneOf(color, random),
      light: [0.6, 1.05],
      wide: 0.0011 * wider,
    });
  }
  return chains;
}
