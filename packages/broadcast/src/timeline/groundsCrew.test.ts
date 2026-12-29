import { distance } from "@blipit/scene3d/field/geometry";
import { MAT_BEHIND, PAST_ALL } from "@blipit/scene3d/field/groundCare";
import type * as GroundsCrew from "@blipit/scene3d/timeline/groundsCrew";
import { dragsAt, halfOf } from "@blipit/scene3d/timeline/groundsCrew";
import { draggedBehind, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import { isBelow } from "./dugoutWay";
import { groundCareAt } from "./groundCare";
import { crewPlan, matsAt } from "./groundsRoutes";
import { buildLoosening } from "./loosenUp";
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
const TOUCHING = 0.75;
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

interface Seen {
  half: number;
  opens: boolean;
  script: PlayScript;
}
const film = (events: PlayEvent[], pacing: Exclude<Pacing, "instant"> = "realistic"): Seen[] => {
  let stage: Stage | null = null;
  return events.map((event) => {
    const { inning, atBat } = event.before;
    const opens = stage !== null && (stage as Stage).coaches !== atBat;
    const script = buildPlayScript(event, { stage, pacing });
    stage = stageAfter(script);
    return { half: halfOf(inning, atBat), opens, script };
  });
};

const crewOf = ({ actors }: PlayScript) => actors.filter(({ role }) => role.startsWith("crew_"));

let events: PlayEvent[];
let games: { park: string; seen: Seen[] }[];
beforeAll(() => {
  events = playGame(SEED).events;
  games = PARKS.map((park) => ({ park, seen: film(playedAt(events, park)) }));
}, 240_000);

describe("the grounds crew in a game", () => {
  it("drags the infield in the breaks this park is used to, and in no others", () => {
    for (const { park, seen } of games) {
      const worked = seen.filter(({ opens, script }) => opens && crewOf(script).length > 0);
      expect(worked.map(({ half }) => half)).toEqual(dragsAt(park));
      for (const { script } of worked) expect(crewOf(script)).toHaveLength(4);
    }
  });

  it("is out of sight before the pitcher comes set, and makes nobody wait", () => {
    for (const { park, seen } of games) {
      off.crew = true;
      const without = film(playedAt(events, park));
      off.crew = false;
      seen.forEach(({ half, opens, script }, i) => {
        expect(crewOf(without[i].script)).toEqual([]);
        expect(script.duration, `#${script.event.seq}`).toBe(without[i].script.duration);
        expect(script.thrownAt).toBe(without[i].script.thrownAt);
        if (!opens || !dragsAt(park).includes(half) || script.thrownAt === undefined) return;
        for (const { visible } of crewOf(script))
          expect(visible[1], `#${script.event.seq}`).toBeLessThan(script.thrownAt - 1.5);
      });
    }
  });

  it("walks through nobody, and nobody jumps from one script to the next", () => {
    for (const { park, seen } of games) {
      let before: { script: PlayScript } | null = null;
      for (const { script } of seen) {
        const crew = crewOf(script);
        for (const one of crew) {
          const others = script.actors.filter((two) => two !== one);
          const until = Math.min(script.duration, one.visible[1]);
          for (let t = one.visible[0]; t < until; t += 0.1)
            for (const two of others) {
              if (t < two.visible[0] || t > two.visible[1]) continue;
              const metres = distance(sampleRoot(one, t).at, sampleRoot(two, t).at);
              const where = `${park} #${script.event.seq} ${one.role} and ${two.role} at ${t.toFixed(1)}`;
              expect(metres, where).toBeGreaterThan(TOUCHING);
            }
          const last = before && crewOf(before.script).find(({ role }) => role === one.role);
          if (last && one.visible[0] === 0) {
            const was = sampleRoot(last, before!.script.duration).at;
            expect(distance(was, sampleRoot(one, 0).at)).toBeLessThan(0.05);
          }
        }
        before = { script };
      }
    }
  });

  it("comes up out of the dugouts and goes back down there", () => {
    for (const kind of ["drag", "stretch"] as const)
      for (const track of crewPlan(kind).tracks) {
        const ends = track.visible.map((t) => sampleRoot(track, t).at);
        for (const at of ends) expect(isBelow(at, at[0] > 0 ? 1 : 0)).toBe(true);
      }
  });

  it("changes nothing about the plays themselves", () => {
    const [first, ...others] = games.map(({ seen }) =>
      seen.map(({ script: { event, significance, hit } }) => [event.seq, significance, hit]),
    );
    for (const game of others) expect(game).toEqual(first);
  });

  it("goes on with its work through a substitution between two halves", () => {
    const [{ park }] = games;
    const [half] = dragsAt(park);
    const all = playedAt(events, park);
    const at = all.findIndex(({ before }) => halfOf(before.inning, before.atBat) === half);
    const { before, inning, battingTeam } = all[at];
    const change = { kind: "session", seq: 9000, inning, battingTeam, before, after: before };
    const [last, between, next] = film([all[at - 1], change as unknown as PlayEvent, all[at]]).map(
      ({ script }) => script,
    );
    expect(crewOf(last)).toHaveLength(4);
    expect(crewOf(between)).toHaveLength(4);
    expect(crewOf(next)).toHaveLength(4);
    for (const track of crewOf(between)) {
      const [was, goesOn] = [last, next].map((script) =>
        crewOf(script).find(({ role }) => role === track.role),
      );
      const joins = [
        [sampleRoot(was!, last.duration), sampleRoot(track, 0)],
        [sampleRoot(track, between.duration), sampleRoot(goesOn!, 0)],
      ];
      for (const [a, b] of joins) expect(distance(a.at, b.at)).toBeLessThan(0.05);
    }
  });

  it("is picked up on the way in at Brisk, and leaves only the raked dirt at Fast", () => {
    const [{ park }] = games;
    const [half] = dragsAt(park);
    for (const pacing of ["brisk", "fast"] as const) {
      const all = playedAt(events, park);
      const end = all.findLastIndex(({ before }) => halfOf(before.inning, before.atBat) === half);
      const seen = film(all.slice(0, end + 1), pacing);
      const opening = seen.find((one) => one.opens && one.half === half)!.script;
      expect(crewOf(opening).length > 0).toBe(pacing === "brisk");
      for (const { visible } of crewOf(opening))
        expect(visible[1]).toBeLessThan(opening.thrownAt! - 0.8);
      const { lanes, worn } = groundCareAt(opening, opening.duration);
      expect(lanes.after).toBeLessThan(worn);
    }
  });
});

describe("the infield they leave behind", () => {
  it("is raked where the mats have been, as far as they have come", () => {
    for (const kind of ["drag", "stretch"] as const) {
      const plan = crewPlan(kind);
      for (const [a, b, ...back] of matsAt(plan, 0)) {
        expect(Math.max(a, b)).toBeLessThan(0);
        expect(back).toEqual([PAST_ALL, PAST_ALL]);
      }
      for (const [a, b, ...back] of matsAt(plan, plan.length)) {
        expect([a, b]).toEqual([PAST_ALL, PAST_ALL]);
        expect(Math.max(...back)).toBeLessThan(0);
      }
      // On the way out more and more of the outer lanes is done, on the way back of the inner ones.
      for (let t = 0; t < plan.length; t += 0.25) {
        const [now, soon] = [matsAt(plan, t), matsAt(plan, t + 0.25)];
        [0, 1].forEach((side) => {
          // They swing about a little until they are on the dirt.
          for (const lane of [0, 1])
            if (now[side][lane] > 0.2)
              expect(soon[side][lane]).toBeGreaterThanOrEqual(now[side][lane] - 0.02);
          for (const lane of [2, 3])
            expect(soon[side][lane]).toBeLessThanOrEqual(now[side][lane] + 0.02);
        });
      }
    }
  });

  it("drags the mats over the lanes that end up raked", () => {
    const [track] = crewPlan("drag").tracks;
    let onDirt = 0;
    for (let t = track.visible[0]; t < track.visible[1]; t += 0.2) {
      const [x, z] = draggedBehind(track, t, MAT_BEHIND).at;
      const metres = Math.hypot(x, z + 18.44);
      if (-z - Math.abs(x) > 2) {
        onDirt += 1;
        expect(metres).toBeGreaterThan(19.9);
        expect(metres).toBeLessThan(29);
      }
    }
    expect(onDirt).toBeGreaterThan(20);
  });

  it("looks the same in a game that is opened again, and in a replay", () => {
    for (const { park, seen } of games) {
      const again = playedAt(events, park);
      seen.forEach(({ script, opens }, i) => {
        if (opens || script.fieldwork || i % 7) return;
        // Joined here, without anything that went before.
        const opened = buildPlayScript(again[i], { stage: null, pacing: "realistic" });
        expect(groundCareAt(opened, 1)).toEqual(groundCareAt(script, script.duration));
      });
    }
  });

  it("gets marks again with every half that is played on it", () => {
    for (const { park, seen } of games) {
      const [first, second] = dragsAt(park);
      const after = (half: number): number => {
        const { script } = seen.findLast((one) => one.half === half && !one.script.fieldwork)!;
        return groundCareAt(script, 0).lanes.after;
      };
      expect(after(first)).toBeLessThan(after(first - 1));
      expect(after(first + 1)).toBeGreaterThan(after(first));
      expect(after(second)).toBeLessThan(after(second - 1));
    }
  });

  it("is dry again by the third inning", () => {
    const [{ seen }] = games;
    const wet = (half: number): number =>
      groundCareAt(seen.find((one) => one.half === half)!.script, 0).wet[1];
    expect(wet(0)).toBeGreaterThan(wet(1));
    expect(wet(1)).toBeGreaterThan(wet(3));
    expect(wet(5)).toBe(0);
  });
});

describe("getting the field ready before a game", () => {
  it("drags, waters and chalks, and is done when that part of it ends", () => {
    for (const seconds of [23, 12, 11]) {
      const script = buildLoosening(events[0], { seconds });
      const crew = crewOf(script);
      const tools = new Set(crew.map(({ equipment }) => equipment.tool));
      expect(tools).toEqual(new Set(["mat", "hose", "cart"]));
      for (const { visible } of crew) expect(visible[1]).toBeLessThan(seconds);
      for (const one of crew)
        for (const two of script.actors.filter((other) => other !== one))
          for (let t = 0; t < one.visible[1]; t += 0.1) {
            if (t < two.visible[0] || t > two.visible[1]) continue;
            const metres = distance(sampleRoot(one, t).at, sampleRoot(two, t).at);
            expect(metres, `${one.role} and ${two.role} at ${t}`).toBeGreaterThan(TOUCHING);
          }
      const [starts, ends] = [groundCareAt(script, 0), groundCareAt(script, seconds)];
      if (seconds > 20) expect(starts.chalkedFrom).toBeGreaterThan(15);
      expect(ends.chalkedFrom).toBe(0);
      if (seconds > 20) expect(ends.wet[1]).toBeGreaterThan(starts.wet[1]);
      expect(ends.swept[0].slice(0, 2)).toEqual([PAST_ALL, PAST_ALL]);
      expect(Math.max(...ends.swept[0].slice(2))).toBeLessThan(0);
    }
  });
});
