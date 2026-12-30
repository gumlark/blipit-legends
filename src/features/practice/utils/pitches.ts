import { forcedThrowOf, type PitchKind, type PlateSpot, type PlayerId } from "@blipit/engine";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import type { PitchCall } from "@feat/gameplay/engineAdapter/practice";

/** What a batter can ask to see. */
export type Family = "mix" | "fast" | "breaking" | "slow" | "forces";

export const FAMILIES: readonly { value: Family; label: string }[] = [
  { value: "mix", label: "Mix" },
  { value: "fast", label: "Fastballs" },
  { value: "breaking", label: "Breaking" },
  { value: "slow", label: "Changeups" },
  { value: "forces", label: "Real throws" },
];

const FAMILY_OF: Record<PitchKind, Exclude<Family, "mix" | "forces">> = {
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

/** The pitches so far that muscles and fingers throw for some pitcher. Everybody has the fastball. */
const BY_FORCES: readonly PitchKind[] = ["fastball", "curveball"];
/** How often such a throw comes among the others. */
const FORCED_SHARE = 0.4;

const within = (
  kinds: readonly PitchKind[],
  family: Family,
  has: (kind: PitchKind) => boolean = (kind) => BY_FORCES.includes(kind),
): readonly PitchKind[] => {
  if (family === "mix") return kinds;
  return kinds.filter((kind) => (family === "forces" ? has(kind) : FAMILY_OF[kind] === family));
};

/** Families that this pitcher throws at least one pitch of. */
export const familiesOf = (kinds: readonly PitchKind[]): Family[] =>
  FAMILIES.map(({ value }) => value).filter((family) => within(kinds, family).length > 0);

const MIDDLE: PlateSpot = { x: 0, y: 0 };
/** From this level on some pitches miss the zone, so that letting one go by is worth something. */
const SOME_MISS = 3;

interface Wanted {
  seed: number;
  number: number;
  kinds: readonly PitchKind[];
  /** Whose arm it is, which decides how the pitches by muscles and fingers come. */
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
  const asked = within(kinds, family, (kind) => forcedThrowOf(pitcher, kind) !== undefined);
  const choices = asked.length > 0 ? asked : kinds;
  if (easy) return { kind: within(kinds, "fast")[0] ?? kinds[0]!, target: MIDDLE };
  const vary = cosmeticFor(`practice:${seed}:${number}`);
  const kind = vary.pick(choices);
  const target = { x: vary.range(-0.65, 0.65), y: vary.range(-0.65, 0.65) };
  const misses = level >= SOME_MISS && vary.chance(0.2);
  const call = { kind, target: misses ? { ...target, x: vary.pick([-1, 1]) * 1.7 } : target };
  const forced = forcedThrowOf(pitcher, kind);
  const isForced = forced && (family === "forces" || vary.chance(FORCED_SHARE));
  return isForced ? { ...call, forced } : call;
};
