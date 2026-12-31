import type { GroundPoint } from "../field/geometry";
import { BOX_ROUND, roundBox } from "../field/groundCare";
import { sampleRoot } from "./sampling";
import type { ActorSegment, ActorTrack } from "./types";

/** What somebody with a stencil does: lay it down, go round it with the chalk, and lift it off. */
export interface BoxWork {
  side: 1 | -1;
  lays: ActorSegment;
  round: ActorSegment;
  lifts: ActorSegment;
}

const known = new WeakMap<ActorTrack, BoxWork | null>();
export const boxWorkOf = (track: ActorTrack): BoxWork | null => {
  let work = known.get(track);
  if (work === undefined) {
    const [lays, round, lifts] = (["crew_lay", "crew_chalk", "crew_lift"] as const).map((name) =>
      track.segments.find(({ motion }) => motion === name),
    );
    const side = lays && sampleRoot(track, lays.t0).at[0] < 0 ? -1 : 1;
    work = lays && round && lifts ? { side, lays, round, lifts } : null;
    known.set(track, work);
  }
  return work;
};

/** Metres of chalk that somebody has laid round a box: as far as the hand has come, and no farther. */
export const chalkedRound = (track: ActorTrack, t: number): number => {
  const work = boxWorkOf(track);
  if (!work || t <= work.round.t0) return 0;
  if (t >= work.round.t1) return BOX_ROUND;
  const metres = roundBox(work.side, sampleRoot(track, t).at as GroundPoint);
  // Where the round begins it also ends.
  const early = t < (work.round.t0 + work.round.t1) / 2;
  if (early) return metres > BOX_ROUND * 0.75 ? 0 : metres;
  return metres < BOX_ROUND * 0.25 ? BOX_ROUND : metres;
};
