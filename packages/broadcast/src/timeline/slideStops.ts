import type { SlideTrack } from "@blipit/engine";
import { BASES, distance } from "@blipit/scene3d/field/geometry";

import type { Bag } from "./fielding";
import type { Stop } from "./followTrack";
import { TICKS } from "./recordedBall";

/** Bases are one-based in the recording and zero-based in the broadcast. */
export const slideStops = (
  slides: SlideTrack[] | undefined,
  runner: string | null,
  to: Bag,
  way: Stop[],
  zero: number,
) => {
  if (!slides) return [];
  // Slides enter the track in time order. The final approach has its own
  // call and settlement, so only split off earlier bags here.
  return slides.flatMap((slide) => {
    if (slide.runner !== runner || slide.bag > to || slide.contact === undefined) return [];
    const bag = (slide.bag - 1) as 0 | 1 | 2;
    const arrive = zero + slide.contact / TICKS;
    // Keep every measured point through the skid and any reach back.
    // The first free tick can be followed by a wait for the ball to get away.
    const last = Math.max(Math.ceil(slide.retouch ?? slide.contact), slide.points.at(-1)?.[0] ?? 0);
    const free = zero + (last + 1) / TICKS;
    let leave = free;
    for (const { t, at } of way) {
      if (t < free) continue;
      // A later return belongs to the next leg of the run.
      if (distance(at, BASES[bag]) >= 0.05) break;
      leave = t;
    }
    return [{ slide, bag, arrive, leave }];
  });
};
