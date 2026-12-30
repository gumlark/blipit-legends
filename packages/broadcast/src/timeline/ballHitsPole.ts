import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { Cue } from "@blipit/scene3d/timeline/types";

type Heard = Extract<Cue, { kind: "sound" }>;

export interface PoleHit {
  t: number;
  at: Vec3;
  /** Metres a second straight into it. */
  speed: number;
  part: "steel" | "screen";
}

/** Metres a second at which it is hardly heard, and from which on it is as loud as it gets. */
const SPEED = { faintest: 2, loudest: 38 } as const;
/** The crack of the bat is at 1. This one stands out over a crowd that sees a home run. */
const LOUDNESS = { from: 0.15, to: 0.9 } as const;

/** What is heard of a ball off a foul pole: louder, and on the steel also brighter, the harder it hits. */
export const ballHitsPole = ({ t, at, speed, part }: PoleHit): Heard[] => {
  const { faintest, loudest } = SPEED;
  const hard = Math.min(1, Math.max(0, (speed - faintest) / (loudest - faintest)));
  const gain = LOUDNESS.from + (LOUDNESS.to - LOUDNESS.from) * hard;
  const heard = { t, kind: "sound", at } as const;
  if (part === "screen") return [{ ...heard, sound: "pole_screen", gain: gain * 0.8 }];
  return [
    { ...heard, sound: "pole", gain },
    { ...heard, sound: "pole_bright", gain: gain * hard },
  ];
};
