import { coachSpot, distance } from "@blipit/scene3d/field/geometry";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { behindRail } from "./dugoutWay";
import { filmPlays } from "./filmPlays.testHelper";
import type { PlayScript } from "./playScript";
import { castFor } from "./stage";
import { CLOSE_ENOUGH } from "./warmups";

const WINDUPS = new Set(["pitch_windup", "pitch_stretch"]);
const TRAVELLING = new Set(["walk", "jog", "run", "bat_walk"]);

type Pacing = "realistic" | "brisk" | "fast";

/** How a play went, as far as where it sends people and the ball is concerned. */
const kindOf = (event: PlayEvent): string => {
  if (event.kind === "steal") return `steal ${event.moves.map(({ to }) => to).join()}`;
  if (event.kind !== "pitch") return event.kind;
  const how = event.outcome === "in_play" ? event.result : event.outcome;
  return `${how}${event.endsHalf ? " ends the half" : ""}`;
};

/** A game, and the kinds of play in it that no game before it in the list has had. */
interface Picked {
  seed: number;
  plays: number;
  scripts: PlayScript[];
}

/**
 * The first play of each kind with the pitch after it, which has to wait until everyone is back.
 * Only these are filmed, once for both tests.
 */
const filmKinds = async (
  seeds: readonly number[],
  pacing: Pacing,
  wanted: (kind: string) => boolean = () => true,
): Promise<Picked[]> => {
  const seen = new Set<string>();
  const films: Picked[] = [];
  for (const seed of seeds) {
    await takeTurn();
    const { events } = playGame(seed);
    const picked = new Set<number>();
    let plays = 0;
    events.forEach((event, i) => {
      const kind = kindOf(event);
      if (seen.has(kind) || !wanted(kind)) return;
      seen.add(kind);
      plays += 1;
      picked.add(i).add(i + 1);
    });
    films.push({ seed, plays, scripts: filmPlays(events, (_, i) => picked.has(i), pacing) });
  }
  return films;
};

/** At the quicker paces, the kinds that send people or the ball furthest. */
const HURRIED = /^(ball|walk|strikeout|single|double|ground_out|fly_out|steal|pi)/;

const films = new Map<Pacing, Picked[]>();
const filmsAt = async (pacing: Pacing): Promise<Picked[]> => {
  const made =
    films.get(pacing) ??
    (pacing === "realistic"
      ? await filmKinds([11, 42, 777], pacing)
      : await filmKinds([11], pacing, (kind) => HURRIED.test(kind)));
  films.set(pacing, made);
  return made;
};

/** Degrees between where someone faces and where the ball goes. */
const turned = (yaw: number, dx: number, dz: number): number => {
  const off = Math.atan2(dx, dz) - yaw;
  return Math.abs((Math.atan2(Math.sin(off), Math.cos(off)) * 180) / Math.PI);
};

describe.each(["realistic", "brisk", "fast"] as const)("at %s pace", (pacing) => {
  it("faces every pitch and throw the way the ball goes", async () => {
    const problems: string[] = [];
    let throws = 0;
    for (const { seed, scripts } of await filmsAt(pacing)) {
      for (const script of scripts) {
        script.ball.forEach((seg, i) => {
          const before = script.ball[i - 1];
          if (seg.kind !== "flight" || before?.kind !== "held") return;
          const track = script.actors.find((a) => a.role === before.by);
          if (!track) return;
          throws += 1;
          const [dx, dz] = [seg.to[0] - seg.from[0], seg.to[2] - seg.from[2]];
          const { yaw } = sampleRoot(track, seg.t0);
          const motion = track.segments.filter((s) => s.t0 <= seg.t0).pop()?.motion;
          const degrees = turned(yaw, dx, dz);
          // On a pivot the feet stay with the bag while the shoulders come around. The turn is as
          // wide as the angle between the feed and first base: most from a shortstop playing deep.
          const limit = motion === "field_pivot" ? 155 : 25;
          if (degrees > limit)
            problems.push(
              `${seed}#${script.event.seq} ${before.by} ${motion} ${degrees.toFixed(0)}° at ${seg.t0.toFixed(1)}`,
            );
        });
      }
    }
    expect(throws).toBeGreaterThan(pacing === "realistic" ? 40 : 20);
    expect(problems.slice(0, 15)).toEqual([]);
  }, 120_000);

  it("never pitches before the field is clear and everyone is set", async () => {
    const problems: string[] = [];
    let pitches = 0;
    let plays = 0;
    for (const picked of await filmsAt(pacing)) {
      const { seed, scripts } = picked;
      plays += picked.plays;
      for (const script of scripts) {
        const { event } = script;
        const note = (text: string) => problems.push(`${seed}#${event.seq} ${text}`);
        const pitcher = script.actors.find((a) => a.role === "P");
        // Any before the last one are warm-up pitches.
        const windup = pitcher?.segments.filter((s) => WINDUPS.has(s.motion)).pop();
        if (!windup) continue;
        pitches++;
        const t = windup.t0;
        const posts = new Map(castFor(event.before).map((m) => [m.role, m]));
        for (const track of script.actors) {
          if (track.team === null || track.visible[0] > t || track.visible[1] <= t) continue;
          const post = posts.get(track.role);
          if (/^coach_(first|third)$/.test(track.role)) {
            const box = coachSpot(track.role === "coach_first" ? "first" : "third");
            if (distance(sampleRoot(track, t).at, box) > 0.6)
              note(`${track.role} is out of the box`);
            continue;
          }
          // Relievers and teammates watching from the dugout are not on the field.
          if (track.role.startsWith("pen_")) continue;
          if (!post) {
            if (!behindRail(sampleRoot(track, t).at, track.team))
              note(`${track.role} is still on the field`);
            continue;
          }
          const metres = distance(sampleRoot(track, t).at, post.at);
          // A fielder this near is where they want to be; the others have marks to stand on.
          const mark = /^(P$|C$|batter|runner)/.test(track.role);
          if (metres > (mark ? 0.45 : CLOSE_ENOUGH))
            note(`${track.role} is ${metres.toFixed(1)} m from their post`);
          const doing = track.segments.filter((s) => s.t0 <= t).slice(-1)[0].motion;
          if (TRAVELLING.has(doing)) note(`${track.role} is still moving`);
        }
        const ball = script.ball.filter((s) => s.t0 <= t).slice(-1)[0];
        if (ball.kind !== "held" || ball.by !== "P") note("the pitcher does not have the ball");
      }
    }
    expect(plays).toBeGreaterThan(pacing === "realistic" ? 20 : 10);
    expect(pitches).toBeGreaterThan(pacing === "realistic" ? 30 : 15);
    // Among many pitches, one fielder may still take a last step within reach of their spot.
    const lastSteps = problems.filter((problem) => problem.endsWith("is still moving"));
    expect(problems.filter((problem) => !lastSteps.includes(problem)).slice(0, 15)).toEqual([]);
    expect(lastSteps.length, lastSteps.join()).toBeLessThan(3);
  }, 120_000);
});
