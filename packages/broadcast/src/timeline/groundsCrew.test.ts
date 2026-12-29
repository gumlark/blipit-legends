import { distance } from "@blipit/scene3d/field/geometry";
import {
  BATTERS_BOX,
  CATCHERS_BOX,
  MAT_BEHIND,
  PAST_ALL,
  STENCIL_AHEAD,
} from "@blipit/scene3d/field/groundCare";
import type * as GroundsCrew from "@blipit/scene3d/timeline/groundsCrew";
import { dragsAt, halfOf } from "@blipit/scene3d/timeline/groundsCrew";
import { draggedBehind, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import { onMat } from "./clearMats";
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

interface Seen {
  half: number;
  opens: boolean;
  script: PlayScript;
  /** What it began with. */
  stage: Stage | null;
}
const film = (events: PlayEvent[], pacing: Exclude<Pacing, "instant"> = "realistic"): Seen[] => {
  let stage: Stage | null = null;
  return events.map((event) => {
    const { inning, atBat } = event.before;
    const opens = stage !== null && (stage as Stage).coaches !== atBat;
    const before = stage;
    const script = buildPlayScript(event, { stage, pacing });
    stage = stageAfter(script);
    return { half: halfOf(inning, atBat), opens, script, stage: before };
  });
};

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

let events: PlayEvent[];
let games: { park: string; seen: Seen[] }[];
beforeAll(() => {
  events = playGame(SEED).events;
  games = PARKS.map((park) => ({ park, seen: film(playedAt(events, park)) }));
}, 240_000);

describe("the grounds crew in a game", () => {
  it("drags the infield in the breaks this park is used to, unless there is no time", () => {
    let shown = 0;
    for (const { park, seen } of games) {
      const worked = seen.filter(({ opens, script }) => opens && crewOf(script).length > 0);
      for (const { half } of worked) expect(dragsAt(park)).toContain(half);
      shown += worked.length;
      for (const { script } of worked) expect(crewOf(script)).toHaveLength(4);
    }
    expect(shown).toBeGreaterThanOrEqual(PARKS.length);
  });

  it("is out of sight before the pitcher comes set, and changes nothing about a play", () => {
    for (const { seen } of games)
      for (const { script, stage } of seen) {
        const crew = crewOf(script);
        if (!crew.length) continue;
        off.crew = true;
        const without = buildPlayScript(script.event, { stage, pacing: "realistic" });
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
    for (const { park, seen } of games)
      for (const { script } of seen) expect(clashes(script), park).toEqual([]);
  });

  it("never sprints with a mat", () => {
    for (const { seen } of games)
      for (const { script } of seen)
        for (const one of crewOf(script))
          for (let t = one.visible[0]; t < one.visible[1]; t += 0.1)
            expect(sampleRoot(one, t).speed, `#${script.event.seq}`).toBeLessThan(TOO_FAST);
  });

  it("is only there in the break itself", () => {
    for (const { seen } of games)
      for (const { opens, script } of seen) if (!opens) expect(crewOf(script)).toEqual([]);
  });

  it("comes up out of the dugouts and goes back down there", () => {
    for (const kind of ["drag", "stretch"] as const)
      for (const track of crewPlan(kind).tracks) {
        const ends = track.visible.map((t) => sampleRoot(track, t).at);
        for (const at of ends) expect(isBelow(at, at[0] > 0 ? 1 : 0)).toBe(true);
      }
  });

  it("stays home at Brisk and Fast, where the dirt is raked all the same", () => {
    const [{ park }] = games;
    const [half] = dragsAt(park);
    for (const pacing of ["brisk", "fast"] as const) {
      const all = playedAt(events, park);
      const end = all.findLastIndex(({ before }) => halfOf(before.inning, before.atBat) === half);
      const seen = film(all.slice(0, end + 1), pacing);
      for (const { script } of seen) expect(crewOf(script)).toEqual([]);
      const opening = seen.find((one) => one.opens && one.half === half)!.script;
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
    expect(onDirt).toBeGreaterThan(12);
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
      expect(tools).toEqual(new Set(["mat", "hose", "cart", "stencil"]));
      for (const { visible } of crew) expect(visible[1]).toBeLessThan(seconds);
      expect(clashes(script)).toEqual([]);
      const [starts, ends] = [groundCareAt(script, 0), groundCareAt(script, seconds)];
      if (seconds > 20) {
        // Whoever sees it from the start finds no chalk on the dirt yet.
        expect(starts.chalkedFrom).toBeGreaterThan(25);
        expect(starts.boxes).toEqual([false, false, false]);
      }
      expect(ends.chalkedFrom).toBe(0);
      expect(ends.boxes).toEqual([true, true, true]);
      if (seconds > 20) expect(ends.wet[1]).toBeGreaterThan(starts.wet[1]);
      expect(ends.swept[0].slice(0, 2)).toEqual([PAST_ALL, PAST_ALL]);
      expect(Math.max(...ends.swept[0].slice(2))).toBeLessThan(0);
    }
  });

  it("chalks each box under a stencil that is lying on it, after the line has come by", () => {
    const script = buildLoosening(events[0], { seconds: 23 });
    const [x, z] = BATTERS_BOX.at;
    const places = [[x, z], [-x, z], CATCHERS_BOX] as const;
    places.forEach((place, n) => {
      const times = Array.from({ length: 23 * 20 }, (_, i) => i / 20);
      const from = times.find((t) => groundCareAt(script, t).boxes[n])!;
      const lying = crewOf(script).filter((person) => {
        const { equipment, segments } = person;
        if (equipment.tool !== "stencil") return false;
        const work = segments.find(
          ({ motion, t0, t1 }) => motion === "crew_stencil" && t0 < from && t1 > from,
        );
        const { at, yaw } = sampleRoot(person, from);
        const middle: [number, number] = [
          at[0] + Math.sin(yaw) * STENCIL_AHEAD,
          at[1] + Math.cos(yaw) * STENCIL_AHEAD,
        ];
        return work && distance(middle, [place[0], place[1]]) < 0.05;
      });
      expect(lying).toHaveLength(1);
      // Nobody else stands on it meanwhile, the umpire least of all.
      for (const other of script.actors.filter((actor) => actor !== lying[0]))
        expect(distance(sampleRoot(other, from).at, [place[0], place[1]])).toBeGreaterThan(1.4);
    });
  });
});
