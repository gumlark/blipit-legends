import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { SoundId } from "@blipit/scene3d/timeline/types";

import type { Knock, KnocksOn } from "./ballBasket";

const SOUNDS: Record<KnocksOn, SoundId> = {
  bucket: "bucket_knock",
  basket: "basket_knock",
  ball: "ball_knock",
  grass: "grass",
};
/** The loudest, far below the bat, and the metres a second from which on it is that loud. */
const LOUDEST = { gain: 0.25, speed: 2.5 } as const;
/** Metres after which a sound is half as loud. */
const HALF = 130;
/** Seconds between two, or they would run into one buzz. */
const APART = 0.03;
/** So many at once, each about this long. */
const AT_ONCE = { most: 4, seconds: 0.15 } as const;
/** Seconds after the crack of the bat that belong to it alone. */
const AFTER_BAT = 0.4;

export interface HeardKnock {
  sound: SoundId;
  at: Vec3;
  gain: number;
}

/** Of all the balls that knock on something, the ones to be heard: a rattle, never a wall of noise. */
export const createKnocks = () => {
  let recent: number[] = [];
  let quietUntil = -Infinity;
  return {
    onBat: (now: number) => {
      quietUntil = now + AFTER_BAT;
    },
    /** The hardest one of this picture, if there is room for it. `now` is in seconds. */
    pick: (knocks: readonly Knock[], now: number): HeardKnock | null => {
      if (!knocks.length || now < quietUntil) return null;
      recent = recent.filter((then) => now - then < AT_ONCE.seconds);
      if (recent.length >= AT_ONCE.most || now - (recent.at(-1) ?? -Infinity) < APART) return null;
      recent.push(now);
      const { on, at, speed } = knocks.reduce((a, b) => (b.speed > a.speed ? b : a));
      const near = 1 / (1 + Math.hypot(...at) / HALF);
      const gain = LOUDEST.gain * Math.min(1, speed / LOUDEST.speed) * near;
      return { sound: SOUNDS[on], at, gain };
    },
  };
};
