import type { Sponsor } from "@blipit/scene3d/timeline/commercials";
import { commercialBefore } from "@blipit/scene3d/timeline/commercials";
import type { State } from "@feat/gameplay/context/index";

import { fnv1a } from "@storage/hash";

import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { pbp, PRIORITY } from "./context";
import { ALTERNATES, COMMERCIALS, CREDITS } from "./phrases/commercials";
import { readSpot, type Spot, spotLines } from "./spots";
import { secondsFor } from "./words";

/** Text for this one game, that every choice made between innings follows from. */
export const gameOf = (state: State) => state.gameInstanceId ?? state.teamLabels.join("|");

/** The commercial in the break before the half that `state` is in. */
export const sponsorOf = (state: State): Sponsor | null =>
  commercialBefore(gameOf(state), state.inning, state.atBat as 0 | 1);

/** Rotate the read with the game, independently of the score and of the booth's other choices. */
const second = (state: State, slot: string) =>
  parseInt(fnv1a(gameOf(state) + "|" + slot), 16) % 2 === 1;
export const commercialPool = (sponsor: Sponsor, state?: State): Spot[] => {
  const pool = [COMMERCIALS[sponsor], ALTERNATES[sponsor]];
  return state && second(state, sponsor) ? pool.reverse() : pool;
};

/** Original recording order, also used for the unvoiced film's timings. */
export const commercialLines = (sponsor: Sponsor) => spotLines(COMMERCIALS[sponsor]);

export const commercial = (booth: Booth, state: State): BoothLine[] => {
  const sponsor = sponsorOf(state);
  if (!sponsor) return [];
  for (const spot of commercialPool(sponsor, state)) {
    const lines = readSpot(booth, spot);
    if (lines.length) return lines;
  }
  return [];
};

/** A short credit in a natural pause. Protect every line around it, including both goodbyes. */
export const credit = (
  booth: Booth,
  state: State,
  when: keyof typeof CREDITS,
  before: BoothLine[],
  after: BoothLine[] = [],
): BoothLine[] => {
  const { deck, available } = booth;
  const key = "sponsor " + when;
  if (before[0]?.speaker !== "play_by_play" || deck.hasTold(key)) return [];
  if (
    when === "pregame" &&
    (state.gameOver || state.inning !== 1 || state.atBat !== 0 || state.pitchKey > 0)
  )
    return [];
  const brand = second(state, "studio") === (when === "pregame") ? "gumlark" : "verticopolis";
  const fresh = CREDITS[when][brand];
  // Older packs have Walt's opening line of the commercial, but no standalone credit.
  const read = deck.offers([fresh], "play_by_play") ? fresh : COMMERCIALS[brand][0];
  if (!deck.offers([read], "play_by_play")) return [];
  const lines = pbp(read, "calm", PRIORITY.chatter);
  // Allow for the turns between speakers and drop a late start, even if the script fit.
  const spare = 1 + 0.26 * (before.length + after.length);
  const latest = available - secondsFor([...lines, ...after]) - spare;
  if (secondsFor(before) > latest) return [];
  deck.tell(key);
  return lines.map((line) => ({ ...line, within: Math.floor(latest * 1000) }));
};
