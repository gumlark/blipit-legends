import { forcedThrowOf, type PitchKind, type PlateSpot, type PlayerId } from "@blipit/engine";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import type { PitchCall } from "@feat/gameplay/engineAdapter/practice";

/** What a batter can ask to see. */
export type Family = "mix" | "fast" | "breaking" | "slow";

export const FAMILIES: readonly { value: Family; label: string }[] = [
  { value: "mix", label: "Mix" },
  { value: "fast", label: "Fastballs" },
  { value: "breaking", label: "Breaking" },
  { value: "slow", label: "Changeups" },
];

const FAMILY_OF: Record<PitchKind, Exclude<Family, "mix">> = {
  fastball: "fast",
  sinker: "fast",
  cutter: "fast",
  slider: "breaking",
  curveball: "breaking",
  changeup: "slow",
  splitter: "slow",
};

export const isFamily = (value: unknown): value is Family =>
  FAMILIES.some((family) => family.value === value);

const within = (kinds: readonly PitchKind[], family: Family): readonly PitchKind[] =>
  family === "mix" ? kinds : kinds.filter((kind) => FAMILY_OF[kind] === family);

/** Families that this pitcher throws at least one pitch of. */
export const familiesOf = (kinds: readonly PitchKind[]): Family[] =>
  FAMILIES.map(({ value }) => value).filter((family) => within(kinds, family).length > 0);

/** The next one in line, and after the last one the first again. */
export const familyAfter = (family: Family, kinds: readonly PitchKind[]): Family => {
  const thrown = familiesOf(kinds);
  return thrown[(thrown.indexOf(family) + 1) % thrown.length]!;
};

const MIDDLE: PlateSpot = { x: 0, y: 0 };
/** From this level on some pitches miss the zone, so that letting one go by is worth something. */
const SOME_MISS = 3;

interface Wanted {
  seed: number;
  number: number;
  kinds: readonly PitchKind[];
  /** Whose arm it is: muscles and fingers throw every pitch, from his slot. */
  pitcher: PlayerId;
  family: Family;
  level: number;
  /** Down the middle and straight, for somebody's first pitches. */
  easy?: boolean;
}

/** What the pitcher throws next, the same for the same seed and number. */
export const chooseCall = ({
  seed,
  number,
  kinds,
  pitcher,
  family,
  level,
  easy,
}: Wanted): PitchCall => {
  const asked = within(kinds, family);
  const choices = asked.length > 0 ? asked : kinds;
  const throws = (kind: PitchKind, target: PlateSpot): PitchCall => ({
    kind,
    target,
    forced: forcedThrowOf(pitcher, kind),
  });
  if (easy) return throws(within(kinds, "fast")[0] ?? kinds[0]!, MIDDLE);
  const vary = cosmeticFor(`practice:${seed}:${number}`);
  const kind = vary.pick(choices);
  const target = { x: vary.range(-0.65, 0.65), y: vary.range(-0.65, 0.65) };
  const misses = level >= SOME_MISS && vary.chance(0.2);
  return throws(kind, misses ? { ...target, x: vary.pick([-1, 1]) * 1.7 } : target);
};
