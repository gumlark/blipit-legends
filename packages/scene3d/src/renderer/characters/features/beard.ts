import type { Color } from "three";

import { cosmeticFor } from "../../../timeline/cosmetic";
import { BEARD_DEPTH, BEARDS, smooth } from "./faceZones";
import { type Growing, PAUSE } from "./growing";
import { Hairdresser } from "./hairdresser";
import type { Vector } from "./hairFall";
import {
  add,
  amount,
  cross,
  flatOn,
  type HairJob,
  lit,
  pad,
  plot,
  type Root,
  scatter,
  toneOf,
  unit,
} from "./hairRoots";
import { type Chains, type Hold, holdAt } from "./hairSwing";
import { takesAfterHead } from "./sideburn";

const CHIN_BLOWS = {
  air: 1.2,
  rub: 30,
  bend: 300,
  shape: [2000, 1200],
  sags: 0.25,
  lifts: 0.5,
} as const;

export interface Grown {
  hair: Hairdresser;
  chains: Chains | null;
}

const COUNT: Partial<Record<string, number>> = {
  mustache: 620,
  goatee: 900,
  chinstrap: 1100,
  short: 3000,
  full: 4200,
  long: 4600,
};
export function* growBeard(job: HairJob, color: Color): Growing<Grown | null> {
  const { skin, features, level, sideburn } = job;
  const { beard } = features;
  const depth = beard && BEARD_DEPTH[beard];
  if (!depth) return null;
  const hair = new Hairdresser();
  const random = cosmeticFor(`beard:${beard}`);
  const long = beard === "long";
  const full = long || beard === "full";
  const plots = plot(skin, { grows: BEARDS[beard] });
  yield;
  // Fuller on the chin than up the cheeks, and never over the lips.
  const chinOf = ({ x, v }: Root) => (1 - smooth(0.05, 0.17, x)) * (1 - smooth(0.555, 0.6, v));
  const lipOf = ({ x, v }: Root) => smooth(0.585, 0.6, v) * (1 - smooth(0.06, 0.1, x));
  // Short beside the ear, as sideburns are.
  const besideEar = ({ x, v }: Root) => smooth(0.14, 0.17, x) * smooth(0.61, 0.7, v);
  const reach = (root: Root): Vector => {
    const chin = chinOf(root);
    const out =
      depth * (0.35 + 0.65 * chin) * (1 - 0.6 * lipOf(root)) * (1 - 0.75 * besideEar(root));
    const hang = long ? 0.05 * chin : beard === "full" ? 0.012 * chin : 0;
    return add([0, -hang, 0.25 * hang], root.n, out);
  };
  let chains: Chains | null = null;
  if (long) {
    const chins = [...new Set(plots.flat())].filter((root) => root.thick > 0.5 && chinOf(root) > 0.85); // prettier-ignore
    const middle = [1, 2].map((k) => chins.reduce((sum, { at }) => sum + at[k], 0) / chins.length);
    const links = [0, 1, 2].map((i): Vector => [0, middle[0] - 0.034 * i, middle[1] + 0.012 * i]);
    chains = { ahead: true, off: 0.012, sway: CHIN_BLOWS, chains: [{ links }] };
  }
  const swung = (root: Root, t: number): Hold => {
    const share = chinOf(root) * t;
    if (!chains || share < 0.02) return root.hold;
    const [bones, weights] = holdAt(chains, 0, 2 * share);
    return [bones.slice(0, 2), weights.slice(0, 2)];
  };
  const { share, wider } = amount(job);
  const down = (root: Root): Vector => unit(flatOn([0, -1, 0.15], root.n));
  const isOwn = ({ x, v }: Root) => takesAfterHead(x, v, 0.5) < 0.1;
  const height = level === "far" ? 0.9 : 0.3;
  if (full || level !== "near")
    // Its triangles are too large for two colors to go into each other.
    pad(hair, sideburn ? plots.filter((corners) => corners.every(isOwn)) : plots, {
      color,
      light: level === "far" ? 0.8 : 0.5,
      height: (root) => reach(root).map((k) => k * height * Math.sqrt(root.thick)) as Vector,
      over: 0.45,
      along: down,
      hat: null,
      hold: (root) => swung(root, height),
    });
  const roots = scatter(plots, COUNT[beard]! * share, random, BEARDS[beard]);
  const tone = color.clone();
  for (const [k, root] of roots.entries()) {
    if (k % PAUSE === 0) yield;
    const { at, n, thick, shade, i } = root;
    const own = random.next();
    const head = sideburn ? takesAfterHead(root.x, root.v, own) : 0;
    // Into a shaved head there are fewer and fewer of them.
    if (sideburn && random.next() < head * sideburn.bare) continue;
    if (sideburn) tone.lerpColors(color, sideburn.color, head);
    const lip = lipOf(root);
    // Thin and light where it goes over into the hair on the head.
    const ear = besideEar(root);
    const tip = reach(root);
    const size = (0.4 + 0.6 * thick) * random.range(0.75, 1.2);
    const lies = full ? 0.012 : 0.0075;
    // Whiskers lie down and out from the middle, and on the lip beside each other.
    const away = Math.sign(at[0]) * (0.25 + 0.7 * lip);
    const comb = unit(flatOn([away + random.range(-0.5, 0.5), -1, 0.1], n));
    const bent = random.range(-0.3, 0.3) * lies;
    const side = cross(n, comb);
    const point = (t: number): Vector =>
      add(
        add(add(at, tip, size * (t * (1.35 - 0.35 * t))), comb, lies * size * t * t),
        side,
        bent * Math.sin(t * 5),
      );
    hair.strand({
      points: long || full ? [at, point(0.35), point(0.7), point(1)] : [at, point(0.5), point(1)],
      holds: long ? (t) => swung(root, t) : root.hold,
      normal: lit(unit(add(n, side, random.range(-0.35, 0.35)))),
      color: toneOf(tone, random),
      light: [0.45 * shade * (1 + 0.5 * ear), 1.1 * shade * (1 + 0.5 * ear)],
      wide: 0.0007 * wider * (1 - 0.2 * ear),
      follows: i,
    });
  }
  return { hair, chains };
}
