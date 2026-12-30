import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { headPoint } from "@blipit/scene3d/timeline/headgear";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import { landsAt } from "./looseGear";
import type { ScriptDraft } from "./scriptDraft";

/** How often a cap comes off on a long run or a dive. Nobody has counted: these are estimates. */
const ON_THE_RUN = 0.012;
/** One fielder in twenty wears a loose one, for good. */
const LOOSE = { share: 0.05, chance: 0.12 };
/** Some pitchers throw so hard that theirs flies off now and then. */
const THROWS_IT_OFF = { share: 0.04, chance: 1 / 15 };
/** Seconds before the ball is at the plate, when the pitcher's body stops short. */
const FOLLOWS_THROUGH = 0.3;
/** Metres a second, and metres from where he set off, that make a long run. */
const FAST = 6;
const LONG = 12;
/** Seconds into a dive at which he lands. */
const LANDS = 0.3;
const FIELDERS = ["1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const;

const chanceFor = (id: string, { share, chance }: typeof LOOSE): number =>
  cosmeticFor(`cap:${id}`).next() < share ? chance : 0;

/**
 * When a cap would come off that man once the ball is in play: as he dives, or at full speed on a
 * long run. Nobody loses one as he jogs out to his place between innings.
 */
const momentFor = (track: ActorTrack, since: number, late: number): number | null => {
  const dive = track.segments.find(({ motion, t0 }) => motion === "field_dive" && t0 > since);
  if (dive) return dive.t0 + LANDS;
  const { path } = track;
  const ends = path[path.length - 1].t;
  let from = sampleRoot(track, since).at;
  let [first, last] = [0, 0];
  for (let t = since; t < ends; t += 0.05) {
    const { at, speed } = sampleRoot(track, t);
    if (speed < 1) from = at;
    if (speed < FAST || Math.hypot(at[0] - from[0], at[1] - from[1]) < LONG) continue;
    // One run only: the first one that is long enough.
    if (last && t > last + 0.3) break;
    first ||= t;
    last = t;
  }
  return first ? first + (last - first) * late : null;
};

/**
 * Now and then a cap falls off a pitcher as he throws, or a fielder at full speed or in a dive. He
 * plays on without it and picks it up afterwards. One in a play at most, and the same one whenever
 * the play is shown.
 */
export const loseCap = (draft: ScriptDraft, event: PitchEvent): void => {
  const { thrownAt } = draft;
  // Nobody goes back for a cap from the dugout.
  if (event.endsHalf || event.endsGame || thrownAt === undefined) return;
  const pitcher = draft.actors.get("P")?.track;
  if (pitcher?.playerId && !pitcher.headgear) {
    const vary = cosmeticFor(`cap:${pitcher.playerId}:${event.seq}`);
    if (vary.chance(chanceFor(pitcher.playerId, THROWS_IT_OFF))) {
      const t = thrownAt - FOLLOWS_THROUGH;
      // He is a long stride ahead of the rubber by then, and it goes on the way he threw.
      const [x, , z] = headPoint(pitcher, t);
      const { yaw } = sampleRoot(pitcher, t);
      const on = vary.range(0.3, 0.6);
      const from: GroundPoint = [x + Math.sin(yaw) * on, z + Math.cos(yaw) * on];
      const to = landsAt(draft, pitcher, { t, carried: 0, aside: vary.range(0.25, 0.6), from });
      pitcher.headgear = { thrown: { t, to } };
      return;
    }
  }
  for (const role of FIELDERS) {
    const track = draft.actors.get(role)?.track;
    if (!track?.playerId || track.headgear || track.equipment.head !== "cap") continue;
    const vary = cosmeticFor(`cap:${track.playerId}:${event.seq}`);
    if (!vary.chance(Math.max(ON_THE_RUN, chanceFor(track.playerId, LOOSE)))) continue;
    const t = momentFor(track, thrownAt, vary.range(0.2, 0.9));
    if (t === null) continue;
    track.headgear = { thrown: { t, to: landsAt(draft, track, { t, carried: 0.3, aside: 0.5 }) } };
    return;
  }
};
