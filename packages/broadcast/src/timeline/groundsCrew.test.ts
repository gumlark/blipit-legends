import { distance } from "@blipit/scene3d/field/geometry";
import {
  BOX_ROUND,
  boxOutline,
  fromBox,
  LANES,
  MAT_BEHIND,
  PAST_ALL,
} from "@blipit/scene3d/field/groundCare";
import { boxWorkOf } from "@blipit/scene3d/timeline/boxChalk";
import { dragsAt, halfOf } from "@blipit/scene3d/timeline/groundsCrew";
import { draggedBehind, sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { onMat } from "./clearMats";
import { isBelow } from "./dugoutWay";
import { groundCareAt } from "./groundCare";
import { workBefore } from "./groundsCrew";
import { CART_AHEAD, crewPlan, matsAt } from "./groundsRoutes";
import { buildLoosening } from "./loosenUp";
import type { PlayScript } from "./playScript";

/** Metres from the chalk to the hand it comes from, seen from above. */
const ARM = 0.45;
/** Metres from middle to middle at which two people walk through each other. */
const TOUCHING = 0.7;
/** One park for each thing the crew may be used to doing. */
const PARKS = [
  ...new Map(
    Array.from({ length: 200 }, (_, i) => `park-${i}`).map((park) => [dragsAt(park).join(), park]),
  ).values(),
];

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

const matchup = makeMatchupState();
const built = new Map<number, PlayScript>();
/** Before a game, built once for all the tests, so don't change anything in it. */
const loosened = (seconds: number): PlayScript => {
  const script =
    built.get(seconds) ??
    buildLoosening(
      { kind: "session", seq: 0, before: matchup, after: matchup, inning: 1, battingTeam: 0 },
      { seconds },
    );
  built.set(seconds, script);
  return script;
};

/** A state in that half of a game at that park. */
const inHalf = (park: string, half: number, outs = 0): State => ({
  ...matchup,
  teams: [matchup.teams[0], park],
  inning: Math.floor(half / 2) + 1,
  atBat: (half % 2) as 0 | 1,
  outs,
});
/** The infield in that half, with no crew about. */
const careIn = (park: string, half: number) =>
  groundCareAt({ event: { before: inHalf(park, half, 2) } }, 0);

describe("the grounds crew's plan", () => {
  it("drags the infield in the breaks this park is used to, unless there is no time", () => {
    for (const park of PARKS)
      for (let half = 1; half < 18; half++) {
        const state = inHalf(park, half);
        const work = workBefore(state, { ready: 100, pacing: "realistic" });
        if (!dragsAt(park).includes(half)) expect(work).toBeNull();
        else {
          const kind = half === halfOf(7, 1) ? "stretch" : "drag";
          expect(work).toMatchObject({ kind, half });
          expect(work!.since + crewPlan(kind).length).toBeLessThan(100);
          expect(workBefore(state, { ready: 8, pacing: "realistic" })).toBeNull();
        }
      }
  });

  it("stays home at Brisk and Fast, where the dirt is raked all the same", () => {
    const [park] = PARKS;
    const [half] = dragsAt(park);
    for (const pacing of ["brisk", "fast"] as const)
      expect(workBefore(inHalf(park, half), { ready: 100, pacing })).toBeNull();
    const { lanes, worn } = careIn(park, half);
    expect(lanes.after).toBeLessThan(worn);
  });

  it("comes up out of the dugouts and goes back down there", () => {
    for (const kind of ["drag", "stretch"] as const)
      for (const track of crewPlan(kind).tracks) {
        const ends = track.visible.map((t) => sampleRoot(track, t).at);
        for (const at of ends) expect(isBelow(at, at[0] > 0 ? 1 : 0)).toBe(true);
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

  it("rakes each lane as far as the mat on that very lane has come", () => {
    const plan = crewPlan("drag");
    const outermostFirst = [...LANES.outer, ...LANES.inner].sort((a, b) => b - a);
    const met = new Set<string>();
    for (let t = 0; t < plan.length; t += 0.1) {
      const fronts = matsAt(plan, t);
      plan.tracks.forEach((track, n) => {
        const [x, z] = draggedBehind(track, t, MAT_BEHIND).at;
        const angle = Math.atan2(-z - 18.44, Math.abs(x));
        const metres = Math.hypot(x, z + 18.44);
        const lane = outermostFirst.findIndex((middle) => Math.abs(metres - middle) < 0.2);
        if (lane < 0 || angle < 0.3 || angle > plan.reach - 0.1) return;
        met.add(`${n} ${lane}`);
        expect(Math.abs(fronts[n >> 1][lane] - angle)).toBeLessThan(0.02);
      });
    }
    // Four people, each out along one lane and back along another.
    expect(met.size).toBe(8);
  });

  it("gets marks again with every half that is played on it", () => {
    for (const park of PARKS) {
      const [first, second] = dragsAt(park);
      const after = (half: number): number => careIn(park, half).lanes.after;
      expect(after(first)).toBeLessThan(after(first - 1));
      expect(after(first + 1)).toBeGreaterThan(after(first));
      expect(after(second)).toBeLessThan(after(second - 1));
    }
  });

  it("is dry again by the third inning", () => {
    const wet = (half: number): number => careIn(PARKS[0], half).wet[1];
    expect(wet(0)).toBeGreaterThan(wet(1));
    expect(wet(1)).toBeGreaterThan(wet(3));
    expect(wet(5)).toBe(0);
  });
});

describe("getting the field ready before a game", () => {
  it("drags, waters and chalks, and is done when that part of it ends", () => {
    for (const seconds of [23, 12, 11]) {
      const script = loosened(seconds);
      const crew = crewOf(script);
      const tools = new Set(crew.map(({ equipment }) => equipment.tool));
      expect(tools).toEqual(new Set(["mat", "hose", "cart", "stencil"]));
      for (const { visible } of crew) expect(visible[1]).toBeLessThan(seconds);
      expect(clashes(script)).toEqual([]);
      const [starts, ends] = [groundCareAt(script, 0), groundCareAt(script, seconds)];
      if (seconds > 20) {
        // Whoever sees it from the start finds no chalk on the dirt yet.
        expect(starts.chalkedFrom).toBeGreaterThan(25);
        expect(starts.boxes[0]).toBeLessThan(0.5);
      }
      expect(ends.chalkedFrom).toBe(0);
      expect(ends.boxes).toEqual([BOX_ROUND, BOX_ROUND]);
      if (seconds > 20) expect(ends.wet[1]).toBeGreaterThan(starts.wet[1]);
      expect(ends.swept[0].slice(0, 2)).toEqual([PAST_ALL, PAST_ALL]);
      expect(Math.max(...ends.swept[0].slice(2))).toBeLessThan(0);
    }
  });

  it("puts chalk only where somebody is laying it, by hand or with a cart", () => {
    // Long enough to have all of it in the picture.
    const seconds = 38;
    const script = loosened(seconds);
    const crew = (n: number) => script.actors.find(({ role }) => role === `crew_${n}`)!;
    const line = (side: 1 | -1, along: number): [number, number] => [
      side * Math.SQRT1_2 * along,
      -Math.SQRT1_2 * along,
    ];
    let was = groundCareAt(script, 0);
    expect(was.boxes).toEqual([0, 0]);
    expect(was.chalkedFrom).toBeGreaterThan(25);
    for (let t = 0.1; t < seconds; t += 0.1) {
      const care = groundCareAt(script, t);
      ([1, -1] as const).forEach((side, n) => {
        const [before, metres] = [was.boxes[n], care.boxes[n]];
        expect(metres).toBeGreaterThanOrEqual(before);
        expect(metres - before, `chalk at once at ${t.toFixed(1)} s`).toBeLessThan(0.35);
        const person = crew(7 + n);
        if (metres > before) {
          const { root, scale, pose } = sampleActor(person, t);
          const [x, , z] = toWorld(root, scale, pose.handL);
          expect(distance(fromBox(side, boxOutline(metres)), [x, z])).toBeLessThan(ARM);
        }
        if (care.chalkedFrom < was.chalkedFrom && care.chalkedFrom > 0) {
          const cart = distance(line(side, care.chalkedFrom), sampleRoot(crew(5 + n), t).at);
          expect(cart).toBeLessThan(CART_AHEAD + 0.1);
        }
      });
      if (care.laneFrom < was.laneFrom && care.laneFrom > 0) {
        const [x, z] = line(1, care.laneFrom);
        const beside: [number, number] = [x + 0.65, z + 0.65];
        expect(distance(beside, sampleRoot(crew(9), t).at)).toBeLessThan(CART_AHEAD + 0.1);
      }
      was = care;
    }
    expect(was).toMatchObject({ boxes: [BOX_ROUND, BOX_ROUND], chalkedFrom: 0, laneFrom: 0 });
  });

  it("shows the stencil once, and has nobody else in a box while it is chalked", () => {
    for (let seconds = 9; seconds <= 40; seconds++) {
      const { shots } = loosened(seconds);
      expect(shots.filter(({ subject }) => /^crew_[78]$/.test(subject ?? "")).length).toBeLessThan(
        2,
      );
    }
    const script = loosened(38);
    for (const [n, side] of [
      [7, 1],
      [8, -1],
    ] as const) {
      const work = boxWorkOf(script.actors.find(({ role }) => role === `crew_${n}`)!)!;
      for (let t = work.lays.t0; t < work.lifts.t1; t += 0.2)
        for (const other of script.actors.filter(
          ({ visible }) => t >= visible[0] && t < visible[1],
        )) {
          const { at } = sampleRoot(other, t);
          const [x, z] = fromBox(side, [0, 0]);
          const inside = Math.abs(at[0] - x) < 0.61 && Math.abs(at[1] - z) < 0.91;
          expect(inside, `${other.role} at ${t.toFixed(1)} s`).toBe(false);
        }
    }
  });
});
