import type { BoothLine } from "../types";
import { estimateSeconds, secondsFor } from "./words";

/** Keep replies together. Allow for slow takes, handoffs and a breath before the pitch. */
export const spareTime = (lines: BoothLine[], available: number) =>
  available - secondsFor(lines) * 1.15 - lines.length * 0.45 - 1;

/** Keep the score and the opening exchange on their cue. Spread the later
 * thoughts through the remaining time without separating a reply from its lead. */
export const spaceOut = (lines: BoothLine[], available: number, opening: BoothLine[] = []) => {
  const all = [...opening, ...lines];
  const spare = spareTime(all, available);
  if (spare < 4 || lines.some((line) => line.within !== undefined)) return all;
  const turns = lines.filter((line) => !line.reply).length;
  // Reserve most of the safety margin for a slow last take. Reclaim some of
  // it on breaks where the opening has already used its share of the clock.
  const pause = (spare + secondsFor(opening) * 0.15 + opening.length * 0.45) / (1 + turns);
  let elapsed = secondsFor(opening);
  for (const line of lines) {
    if (!line.reply) {
      elapsed += pause;
      line.startMs = Math.round(elapsed * 1000);
    }
    elapsed += estimateSeconds(line.text) + 0.26;
  }
  return all;
};
