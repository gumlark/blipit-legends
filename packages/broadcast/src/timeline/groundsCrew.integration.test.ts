import { distance } from "@blipit/scene3d/field/geometry";
import type * as GroundsCrew from "@blipit/scene3d/timeline/groundsCrew";
import { dragsAt, halfOf } from "@blipit/scene3d/timeline/groundsCrew";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import { onMat } from "./clearMats";
import { isBelow } from "./dugoutWay";
import { groundCareAt } from "./groundCare";
import type { PlayScript } from "./playScript";
import { type Stage, stageAfter } from "./stage";

/** Keeps every crew at home, to see what a game is like without them. */
const off = vi.hoisted(() => ({ crew: false }));
vi.mock("@blipit/scene3d/timeline/groundsCrew", async (original) => {
  const real = await original<typeof GroundsCrew>();
  return {
    ...real,
    dragsBefore: (...at: Parameters<typeof real.dragsBefore>) =>
      !off.crew && real.dragsBefore(...at),
  };
});

/** Metres from middle to middle at which two people walk through each other. */
const TOUCHING = 0.7;
/** Metres a second nobody gets to with a mat behind. */
const TOO_FAST = 8;
/** Set to look at other games than usual, as in the other broadcast tests. */
const SEED = 42 + Number(process.env.BROADCAST_SEED ?? 0);

/** One park for each thing the crew may be used to doing. */
const PARKS = [
  ...new Map(
    Array.from({ length: 200 }, (_, i) => `park-${i}`).map((park) => [dragsAt(park).join(), park]),
  ).values(),
];

const playedAt = (events: PlayEvent[], park: string): PlayEvent[] =>
  events.map((event) => {
    const at = <T extends PlayEvent["before"]>(state: T): T => ({
      ...state,
      teams: [state.teams[0], park],
    });
    return { ...event, before: at(event.before), after: at(event.after) };
  });

const halfIn = ({ before }: PlayEvent): number => halfOf(before.inning, before.atBat);
const realistic = (event: PlayEvent, stage: Stage | null): PlayScript =>
  buildPlayScript(event, { stage, pacing: "realistic" });

/** The last play of a half, the break after it and the play after that. */
interface Break {
  half: number;
  last: PlayScript;
  opening: PlayScript;
  /** What the opening began with. */
  stage: Stage;
  next: PlayScript;
}

/** Seconds between two looks at somebody by a mat, and the room for a foot beside it. */
const LOOKS = 0.05;
const FOOT = 0.15;
/** Whoever brushes the edge of a mat is off it before anybody has seen it. */
const BRUSHES = 0.2;

/** Everybody the crew walk through, and everybody who stands on a mat. */
const clashes = (script: PlayScript): string[] =>
  crewOf(script).flatMap((one) =>
    script.actors.flatMap((two) => {
      if (one === two) return [];
      const until = Math.min(script.duration, one.visible[1], two.visible[1]);
      let [nearest, stands] = [Infinity, 0];
      for (let t = Math.max(0, one.visible[0], two.visible[0]); t < until; t += LOOKS) {
        const at = sampleRoot(two, t).at;
        if (isBelow(at, at[0] > 0 ? 1 : 0)) continue;
        nearest = Math.min(nearest, distance(at, sampleRoot(one, t).at));
        if (one.equipment.tool === "mat" && onMat(one.path, at, { t, room: FOOT })) stands += LOOKS;
      }
      const who = `#${script.event.seq} ${one.role} and ${two.role}`;
      return [
        ...(nearest < TOUCHING ? [`${who}: ${nearest.toFixed(2)} m`] : []),
        ...(stands > BRUSHES ? [`${who}: ${stands.toFixed(2)} s on the mat`] : []),
      ];
    }),
  );

const crewOf = ({ actors }: PlayScript) => actors.filter(({ role }) => role.startsWith("crew_"));

let breaks: { park: string; seen: Break[] }[];
beforeAll(() => {
  const { events } = playGame(SEED);
  breaks = PARKS.map((park) => {
    const played = playedAt(events, park);
    const [first, second] = dragsAt(park);
    // The two breaks in which the crew comes, and one in which it doesn't.
    const seen = [first, second, first + 1].map((half): Break => {
      const i = played.findIndex((event) => halfIn(event) === half);
      const last = realistic(played[i - 1], null);
      const stage = stageAfter(last);
      const opening = realistic(played[i], stage);
      const next = realistic(played[i + 1], stageAfter(opening));
      return { half, last, opening, stage, next };
    });
    return { park, seen };
  });
}, 60_000);

const scriptsOf = ({ last, opening, next }: Break): PlayScript[] => [last, opening, next];

describe("the grounds crew in the breaks of a game", () => {
  it("comes out, four of them, in the breaks this park is used to and no other", () => {
    for (const { park, seen } of breaks) {
      const worked = seen.filter(({ opening }) => crewOf(opening).length > 0);
      expect(worked.length, park).toBeGreaterThan(0);
      for (const { half, opening } of worked) {
        expect(dragsAt(park)).toContain(half);
        expect(crewOf(opening)).toHaveLength(4);
      }
    }
  });

  it("is only there in the break itself", () => {
    for (const { seen } of breaks)
      for (const { last, next } of seen) expect([...crewOf(last), ...crewOf(next)]).toEqual([]);
  });

  it("is out of sight before the pitcher comes set, and changes nothing about a play", () => {
    for (const { seen } of breaks)
      for (const { opening: script, stage } of seen) {
        const crew = crewOf(script);
        if (!crew.length) continue;
        off.crew = true;
        const without = realistic(script.event, stage);
        off.crew = false;
        const where = `#${script.event.seq}`;
        expect(crewOf(without)).toEqual([]);
        expect(script.duration, where).toBe(without.duration);
        expect(script.thrownAt).toBe(without.thrownAt);
        expect(script.significance).toBe(without.significance);
        expect(script.hit).toEqual(without.hit);
        if (script.thrownAt === undefined) continue;
        for (const { visible } of crew)
          expect(visible[1], where).toBeLessThan(script.thrownAt - 1.5);
      }
  });

  it("walks through nobody, and nobody stands on a mat", () => {
    for (const { park, seen } of breaks)
      for (const script of seen.flatMap(scriptsOf)) expect(clashes(script), park).toEqual([]);
  });

  it("never sprints with a mat", () => {
    for (const { seen } of breaks)
      for (const { opening } of seen)
        for (const one of crewOf(opening))
          for (let t = one.visible[0]; t < one.visible[1]; t += 0.1)
            expect(sampleRoot(one, t).speed, `#${opening.event.seq}`).toBeLessThan(TOO_FAST);
  });

  it("leaves a field that looks the same in a game that is opened again, and in a replay", () => {
    for (const { seen } of breaks)
      for (const { next } of seen) {
        // Joined here, without anything that went before.
        const opened = realistic(next.event, null);
        expect(groundCareAt(opened, 1)).toEqual(groundCareAt(next, next.duration));
      }
  });
});
