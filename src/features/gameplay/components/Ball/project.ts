import { behindRail, isBelow } from "@blipit/broadcast/timeline/dugoutWay";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import {
  bodyAt,
  gameBallShows,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorSegment, ActorTrack } from "@blipit/scene3d/timeline/types";

import { bags, playersAt } from "../Diamond/markers";
import { TICKS_PER_SECOND } from "./constants";

export interface Projected {
  role: ActorRole;
  team: 0 | 1 | null;
  playerId: string | null;
  at: GroundPoint;
  offense: boolean;
}

// For these movements the hips travel even while the path stays in place.
const CARRIED = new Set<ActorSegment["motion"]>([
  "slide_feet",
  "slide_head",
  "slide_hook",
  "slide_popup",
  "field_slide",
  "field_dive",
  "field_layout",
  "runner_break",
  "runner_tag_break",
  "bat_drop_run",
  "bat_bunt_run",
]);

const position = (track: ActorTrack, time: number): GroundPoint => {
  const root = sampleRoot(track, time);
  const segment = track.segments.findLast(({ t0 }) => t0 <= time);
  if (!segment || time > segment.t1 || !CARRIED.has(segment.motion)) return root.at;
  const [x, , z] = toWorld(root, track.physique.height, bodyAt(track, time).pelvis);
  return [x, z];
};

/** The character's hips can still be arriving after a foot has touched
 * the base. For a live batted ball the recording gives the actual ground
 * track between contacts. Never extrapolate it through the next changeover. */
function onBases(script: PlayScript, time: number) {
  const { event } = script;
  if (event.kind !== "pitch" || !event.recorded?.track || !event.recorded.launch) return;
  const { track } = event.recorded;
  const tick = (time - contactOf(script)) * TICKS_PER_SECOND;
  if (tick < track.from || tick > track.from + track.every * (track.rows.length - 1)) return;
  const runners = playersAt(track, tick)?.slice(9);
  if (!runners?.length) return;
  return (id: string) => {
    const measured = runners.find((runner) => runner.id === id);
    if (!measured) return;
    const base = event.after.baseRunnerIds.indexOf(id);
    const touched =
      base >= 0 &&
      !event.endsHalf &&
      event.recorded?.steps.some(
        (step) =>
          step.type === "touched" &&
          step.runner === id &&
          step.bag === base + 1 &&
          tick + 1e-6 >= step.tick,
      );
    const oversliding = track.slides?.some(
      (slide) =>
        slide.runner === id &&
        slide.bag === base + 1 &&
        slide.way === 1 &&
        slide.lost !== undefined &&
        slide.retouch !== undefined &&
        tick >= slide.lost &&
        tick < slide.retouch,
    );
    return touched && !oversliding ? bags[base] : measured.at;
  };
}

/** Read one frame of the Director's current act, including any players still walking off. */
export function project({ script, time }: { script: PlayScript; time: number }): {
  actors: Projected[];
  ball?: [number, number, number];
} {
  const actors: Projected[] = [];
  const runner = onBases(script, time);
  for (const track of script.actors) {
    const { team, playerId, visible } = track;
    // The animation script calls every arriving substitute "relief".
    // The field key and glyph need the actual baseball assignment.
    let { role } = track;
    if (role === "relief") {
      const { event } = script;
      if (event.kind === "pinch_hitter") role = "batter";
      if (event.kind === "pinch_runner")
        role = (["runner_1", "runner_2", "runner_3"] as const)[event.base];
    }
    if (time < visible[0] || time > visible[1] || /^(ump|coach|bench|pen|crew)_/.test(role))
      continue;
    const running = role === "batter" || role.startsWith("runner_");
    const at = (running && playerId ? runner?.(playerId) : undefined) ?? position(track, time);
    if (team !== null && (behindRail(at, team) || isBelow(at, team))) continue;
    actors.push({ role, team, playerId, at, offense: team === script.event.battingTeam });
  }
  const ball = gameBallShows(script, time) ? sampleBall(script, time) : null;
  return ball ? { actors, ball: [...ball] } : { actors };
}
