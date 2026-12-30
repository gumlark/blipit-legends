import { type HairStyle, type PlayerFeatures, USUAL_HAIR_LENGTH } from "@blipit/league";
import { type BufferGeometry, Color } from "three";

import { cosmeticFor } from "../../../timeline/cosmetic";
import { growBeard } from "./beard";
import { hairZone } from "./faceZones";
import { type Growing, PAUSE } from "./growing";
import { Hairdresser } from "./hairdresser";
import { MIDDLE, type Vector } from "./hairFall";
import {
  add,
  amount,
  cross,
  earsOf,
  flatOn,
  type HairJob,
  isUnder,
  lit,
  pad,
  plot,
  roomBeside,
  type Root,
  scatter,
  toneOf,
  tuckPaths,
  unit,
} from "./hairRoots";
import type { Chains } from "./hairSwing";
import { hangDreads, hangLoose, tieTail } from "./longHair";
import { ScalpMap } from "./scalpMap";

export type { HairJob } from "./hairRoots";

/** Hair above this is always inside a hat. */
const COVERED = 1.785;
interface Cut {
  /** Metres off the scalp, and how much more at the full length. */
  off: readonly [base: number, more: number];
  /** How far a hair lies along the scalp. */
  lies: readonly [base: number, more: number];
  count: number;
  wide: number;
}
const CUTS: Partial<Record<HairStyle, Cut>> = {
  buzz: { off: [0.003, 0], lies: [0.0025, 0], count: 3400, wide: 0.0006 },
  straight: { off: [0.005, 0.004], lies: [0.026, 0.02], count: 3600, wide: 0.0009 },
  curly: { off: [0.009, 0.024], lies: [0.012, 0.012], count: 1400, wide: 0.0014 },
  dreadlocks: { off: [0.005, 0], lies: [0.02, 0], count: 2200, wide: 0.001 },
  ponytail: { off: [0.0035, 0], lies: [0.04, 0], count: 4200, wide: 0.0009 },
};

/** From this length on, straight and curly hair hangs down instead of ending at the neck. */
const HANGS = 0.12;
const falls = ({ hair, hairLength = USUAL_HAIR_LENGTH }: PlayerFeatures): boolean =>
  (hair === "straight" || hair === "curly") && hairLength > HANGS;

/** Metres that a hair at least has, and that a curl stays away from an ear. */
const [SHORTEST, CURL] = [0.002, 0.004];
/** A sideburn is in front of an ear, and up to this much higher than its top. */
const SIDEBURN = 0.02;
/** How many times as many hairs grow on a whole head as below a hat. */
const WHOLE = 1.8;
/** Metres; the skull is about a ball of this size. */
const ROUND = 0.16;

function* growScalp(hair: Hairdresser, job: HairJob, color: Color): Growing<void> {
  const { skin, features, level, hat } = job;
  const { hair: style, hairLength = USUAL_HAIR_LENGTH } = features;
  const cut = style && CUTS[style];
  if (!cut) return;
  const random = cosmeticFor(`scalp:${style}`);
  const curls = style === "curly";
  const tied = style === "ponytail" || style === "dreadlocks";
  const off = cut.off[0] + cut.off[1] * hairLength;
  const lies = cut.lies[0] + cut.lies[1] * hairLength;
  const looseness = curls ? 0.7 : 0.25;
  const plots = plot(skin, { grows: hairZone, below: hat ? COVERED : undefined });
  yield;
  const ears = earsOf(skin);
  const isSideburn = ([, y, z]: Vector) => z > ears.z[1] - 0.004 && y < ears.y[1] + SIDEBURN;
  /** Tied hair runs back to where it is tied, other hair falls down and a little back. */
  const comb = ({ at, n }: Pick<Root, "at" | "n">): Vector => {
    if (isSideburn(at)) return unit(flatOn([0, -1, 0.05], n));
    return unit(flatOn(tied ? [-at[0] * 2, 1.72 - at[1], -0.09 - at[2]] : [0, -1, -0.45], n));
  };
  const height = level === "far" ? 0.9 : 0.2;
  // Close by, the skin itself has the color of hair that lies flat on it.
  if (level === "far" || !(tied || style === "buzz"))
    // … and a sideburn is too thin for more than its hairs.
    pad(
      hair,
      level === "far" ? plots : plots.filter((all) => !all.some(({ at }) => isSideburn(at))),
      {
        color,
        light: level === "far" ? 0.8 : 0.5,
        height: ({ n, thick }) => n.map((k) => k * off * height * Math.sqrt(thick)) as Vector,
        over: 0.5,
        along: comb,
        hat,
        looseness,
      },
    );
  const { share, wider } = amount(job);
  /** Few hairs show behind the ears under others that hang there. */
  const hidden = falls(features) ? 0.8 : 0;
  const planned = scatter(plots, cut.count * share * (hat ? 1 : WHOLE), random, hairZone).filter(
    ({ at }) => at[2] > MIDDLE[2] - 0.03 || !random.chance(hidden),
  );
  const scalp = new ScalpMap(plots);
  const steps = curls ? (level === "near" ? 8 : 4) : 3;
  yield;
  const pathOf = (root: Root) => {
    const { at, n, thick } = root;
    const way = comb(root);
    const side = cross(n, way);
    const grown = (0.25 + 0.75 * thick) * random.range(0.75, 1.15);
    const room = roomBeside(ears, at, way, (curls ? CURL : 0) + SHORTEST);
    // Sideburns are short, whatever the rest is like.
    const most = isSideburn(at) ? Math.min(room, 0.015) : room;
    const size = Math.min(grown, Math.max(SHORTEST, most) / lies);
    const [aside, start] = [random.range(-0.25, 0.25), random.range(0, 6.3)];
    const spin = random.range(6, 10) * (random.chance(0.5) ? 1 : -1);
    const round = curls ? 0.0035 * random.range(0.7, 1.3) : 0;
    const path = Array.from({ length: steps + 1 }, (_, i): Vector => {
      const t = i / steps;
      const up = off * size * (curls ? t ** 0.7 : Math.sin(Math.min(1, t * 1.4) * 1.57));
      const flat = lies * size * t;
      // The scalp curves away under a hair that lies on it.
      const curves = (flat * flat) / (2 * ROUND);
      const curl = start + spin * t;
      const open = round * Math.min(1, t * 3);
      return add(
        add(
          add(at, n, up - curves + open * Math.cos(curl) * 0.5),
          way,
          flat + open * Math.cos(curl),
        ),
        side,
        aside * flat + open * Math.sin(curl),
      );
    });
    return { root, side, path };
  };
  for (let from = 0; from < planned.length; from += PAUSE) {
    const grown = planned.slice(from, from + PAUSE).map(pathOf);
    const seen = grown.filter(({ path }) => !(isUnder(path[0], hat) && isUnder(path[steps], hat)));
    tuckPaths(
      seen.map(({ path }) => path),
      hat,
      looseness,
    );
    for (const { root, side, path } of seen) {
      // Clipped hair stands up, so it can't end up inside.
      if (lies > off) scalp.lift(path);
      const { n, hold, shade } = root;
      hair.strand({
        points: path,
        holds: hold,
        normal: lit(unit(add(n, side, random.range(-0.4, 0.4)))),
        color: toneOf(color, random),
        light: [0.5 * shade, 1.05 * shade],
        wide: cut.wide * wider,
      });
    }
    yield;
  }
}

/** One mesh of hair, and how it swings, if it is long enough. */
export interface HairPiece {
  geometry: BufferGeometry;
  chains: Chains | null;
}
export interface Hair {
  hair: HairPiece | null;
  beard: HairPiece | null;
}
/** The hair and beard that stand off somebody's skin, or null where all of it is painted on. */
export function* growHair(job: HairJob): Growing<Hair> {
  const { features, hairColor, skin } = job;
  const { hair: style } = features;
  const own = new Color(features.hairColor ?? hairColor);
  const beard = yield* growBeard(job, new Color(features.beardColor ?? own));
  const hair = new Hairdresser();
  yield* growScalp(hair, job, own);
  let chains: Chains | null = null;
  if (falls(features)) chains = yield* hangLoose(hair, job, own, style === "curly");
  if (style === "dreadlocks") chains = yield* hangDreads(hair, job, own);
  if (style === "ponytail") chains = yield* tieTail(hair, job, own);
  yield;
  const grown: Hair = {
    hair: hair.empty ? null : { geometry: hair.finish(), chains },
    beard: null,
  };
  yield;
  // A beard goes along with the face.
  if (beard) {
    const moves = skin.morphAttributes.position as never;
    grown.beard = { geometry: beard.hair.finish(moves), chains: beard.chains };
  }
  return grown;
}
