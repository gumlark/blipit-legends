import type { EditorPlayer, EditorPlayerPatch } from "./editorState";
import { HITTER_STAT_CAP, hitterStatTotal, PITCHER_STAT_CAP } from "./statBudget";

/** Main ratings, before they are moved around a little and made to fit the points. */
type Three = readonly [number, number, number];

type HitterKind = { name: string; bat: Three; glove: number };

const HITTERS = {
  slugger: { name: "A slugger", bat: [46, 86, 26], glove: 44 },
  contact: { name: "A contact hitter", bat: [80, 34, 42], glove: 56 },
  speedster: { name: "A speedster", bat: [54, 24, 84], glove: 60 },
  glove: { name: "A glove man", bat: [46, 32, 48], glove: 86 },
  allRound: { name: "An all-rounder", bat: [54, 50, 48], glove: 60 },
} satisfies Record<string, HitterKind>;

const PITCHERS = {
  thrower: { name: "A hard thrower", arm: [84, 34, 44] },
  control: { name: "A control pitcher", arm: [40, 80, 42] },
  breaking: { name: "A breaking-ball pitcher", arm: [42, 40, 80] },
  allRound: { name: "An all-round pitcher", arm: [54, 54, 52] },
} satisfies Record<string, { name: string; arm: Three }>;

type Shares<Kind extends string> = Readonly<Record<Kind, number>>;
type HitterShares = Shares<keyof typeof HITTERS>;

const CORNER: HitterShares = { slugger: 4, contact: 2, speedster: 2, glove: 1, allRound: 3 };
/** What kinds of hitters play where. */
const AT_POSITION: Readonly<Partial<Record<string, HitterShares>>> = {
  C: { slugger: 2, contact: 1, speedster: 0, glove: 4, allRound: 3 },
  "1B": { slugger: 5, contact: 3, speedster: 0, glove: 1, allRound: 2 },
  "2B": { slugger: 0, contact: 3, speedster: 2, glove: 3, allRound: 2 },
  "3B": { slugger: 3, contact: 2, speedster: 0, glove: 3, allRound: 2 },
  SS: { slugger: 0, contact: 2, speedster: 3, glove: 5, allRound: 2 },
  LF: CORNER,
  CF: { slugger: 1, contact: 1, speedster: 5, glove: 3, allRound: 2 },
  RF: CORNER,
  DH: { slugger: 6, contact: 3, speedster: 0, glove: 0, allRound: 1 },
};
const STARTERS: Shares<keyof typeof PITCHERS> = {
  thrower: 2,
  control: 3,
  breaking: 3,
  allRound: 3,
};
const RELIEVERS: Shares<keyof typeof PITCHERS> = {
  thrower: 5,
  control: 2,
  breaking: 3,
  allRound: 1,
};

/** Nobody rolled is hopeless or perfect at anything. */
const LOWEST = 15;
const HIGHEST = 95;
/** How far a rating strays from what is usual for its kind. */
const SPREAD = 8;

const within = (value: number): number => Math.max(LOWEST, Math.min(HIGHEST, Math.round(value)));

const pickKind = <Kind extends string>(shares: Shares<Kind>, random: () => number): Kind => {
  const kinds = Object.entries(shares) as [Kind, number][];
  let left = random() * kinds.reduce((sum, [, share]) => sum + share, 0);
  return (kinds.find(([, share]) => (left -= share) < 0) ?? kinds[kinds.length - 1])[0];
};

const near = (middle: number, random: () => number): number =>
  within(middle + (random() * 2 - 1) * SPREAD);

/** Three ratings that use up exactly the points there are. */
const spend = (usual: Three, points: number, random: () => number): [number, number, number] => {
  const three = usual.map((middle) => near(middle, random)) as [number, number, number];
  // A point at a time, so that everybody keeps their strengths.
  for (let at = 0, left = points - three[0] - three[1] - three[2]; left !== 0; at = (at + 1) % 3) {
    const by = Math.sign(left);
    const next = three[at] + by;
    if (next < LOWEST || next > HIGHEST) continue;
    three[at] = next;
    left -= by;
  }
  return three;
};

const between = (low: number, high: number, random: () => number): number =>
  Math.round(low + random() * (high - low));

export interface RolledRatings {
  /** What came out, in words. */
  text: string;
  patch: EditorPlayerPatch;
}

/** New ratings for one player, of a kind that suits their position, for exactly the points they have. */
export const rolledRatings = (
  player: EditorPlayer,
  random: () => number = Math.random,
): RolledRatings => {
  if (player.role === "pitcher") {
    const isStarter = (player.pitchingRole ?? player.position) === "SP";
    const { name, arm } = PITCHERS[pickKind(isStarter ? STARTERS : RELIEVERS, random)];
    const [velocity, control, movement] = spend(arm, PITCHER_STAT_CAP, random);
    const stamina = isStarter ? between(66, 86, random) : between(42, 62, random);
    return {
      text: `${name}: velocity ${velocity}, control ${control}, movement ${movement}.`,
      patch: { velocity, control, movement, stamina, fielding: between(40, 75, random) },
    };
  }
  const { name, bat, glove } = HITTERS[pickKind(AT_POSITION[player.position] ?? CORNER, random)];
  const fielding = near(glove, random);
  const forGlove = hitterStatTotal({ contact: 0, power: 0, speed: 0, fielding });
  const [contact, power, speed] = spend(bat, HITTER_STAT_CAP - forGlove, random);
  return {
    text: `${name}: contact ${contact}, power ${power}, speed ${speed}, fielding ${fielding}.`,
    patch: { contact, power, speed, fielding, stamina: between(45, 75, random) },
  };
};
