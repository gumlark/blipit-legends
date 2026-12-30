import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance } from "@blipit/scene3d/field/geometry";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, RunnerMove } from "@feat/gameplay/context/playEvents";

import { bagSpot } from "./fielding";
import { roleOf } from "./inPlay";
import { clearOf } from "./maskOff";
import type { ScriptDraft } from "./scriptDraft";

/**
 * How often a helmet comes off by how many bases somebody runs. It happens mostly on triples, far
 * less on doubles and hardly ever on the way to first; the shares themselves are estimates.
 */
const BY_BASES = [0, 0.004, 0.07, 0.3] as const;
/** One player in twenty wears a loose one, for good. */
const LOOSE = { share: 0.05, times: 5, most: 0.9 };
/** Metres before the last bag at which it falls: at full speed, and near enough to go back for. */
const FALLS = { from: 6.5, to: 11 };
/** Metres a second at which he has to be running. */
const FULL_SPEED = 5;
/** Seconds of his own way that it goes along, and how far aside, metres. */
const CARRIED = 0.4;
const ASIDE = 0.45;

const chanceOf = (id: string, bases: number): number => {
  const isLoose = cosmeticFor(`helmet:${id}`).next() < LOOSE.share;
  return Math.min(LOOSE.most, BY_BASES[bases] * (isLoose ? LOOSE.times : 1));
};

/** Bases he ran to a bag he stays on. Nobody goes back for a helmet from the dugout. */
const basesOf = ({ from, to }: RunnerMove): 0 | 1 | 2 | 3 =>
  typeof to === "number" ? ((to - (from === "batter" ? -1 : from)) as 0 | 1 | 2 | 3) : 0;

/** The moment on the way to his last bag when he is that far from it. */
const momentAt = (track: ActorTrack, bag: GroundPoint, away: number): number | null => {
  const [starts, ends] = [track.path[0].t, track.path[track.path.length - 1].t];
  for (let t = ends; t > starts; t -= 0.02) {
    const { at, speed } = sampleRoot(track, t);
    if (distance(at, bag) >= away) return speed >= FULL_SPEED ? t : null;
  }
  return null;
};

/**
 * Now and then a helmet falls off a runner at full speed. He runs on without it, and it lies where
 * it fell until he goes back for it. One at a time, and the same one whenever the play is shown.
 */
export const loseHelmet = (draft: ScriptDraft, event: PitchEvent): void => {
  if (event.endsGame) return;
  for (const move of event.moves) {
    const { playerId, to } = move;
    const actor = draft.actors.get(roleOf(move));
    if (!playerId || !actor || actor.track.equipment.head !== "helmet") continue;
    const { track } = actor;
    // He has only just put it back on.
    if (track.headgear) continue;
    const vary = cosmeticFor(`helmet:${playerId}:${event.seq}`);
    if (!vary.chance(chanceOf(playerId, basesOf(move)))) continue;
    const t = momentAt(track, bagSpot(to as 0 | 1 | 2), vary.range(FALLS.from, FALLS.to));
    if (t === null) continue;
    const [{ at }, { at: soon }] = [sampleRoot(track, t), sampleRoot(track, t + 0.1)];
    const way = [(soon[0] - at[0]) / 0.1, (soon[1] - at[1]) / 0.1];
    const speed = Math.hypot(...way);
    const spots = [1, -1].map((side): GroundPoint => {
      const aside = (side * ASIDE) / speed;
      return [at[0] + way[0] * CARRIED - way[1] * aside, at[1] + way[1] * CARRIED + way[0] * aside];
    });
    const room = (spot: GroundPoint): number =>
      Math.min(...[...draft.actors.values()].map((one) => clearOf(one.track, spot, t + 0.5)));
    const spot = room(spots[0]) >= room(spots[1]) ? spots[0] : spots[1];
    track.headgear = { thrown: { t, to: spot } };
    return;
  }
};
