import { distance, fenceDistance } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { flightSpanAt } from "@blipit/scene3d/timeline/flightSpan";
import { sampleActor, sampleBall, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { battedBallOf } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { takeTurn } from "@test/helpers/takeTurn";

import { bagSpot } from "./fielding";
import { filmPlaysOf } from "./filmPlays.testHelper";
import type { PlayScript } from "./playScript";
import { recordedSpot } from "./recordedPlay";

/** Gumlark, 2026-12-22: "No jumping at the wall to try to catch or anything? Diving catches?
 * Catch runner tagging up?" */
vi.setConfig({ testTimeout: 300_000 });

const DIVES: ReadonlySet<MotionName> = new Set(["field_dive", "field_layout"]);
const LEAPS: ReadonlySet<MotionName> = new Set(["field_leap", "field_wall_leap"]);
const AT_WALL: ReadonlySet<MotionName> = new Set(["field_wall_catch", "field_wall_leap"]);
/** The first game looked at, and no more games than this if a kind of play stays away. */
const FIRST = 103;
const MOST_GAMES = 60;
/** Seconds in the air from which a runner on third is back on the bag. */
const UP = 2.5;

interface Play {
  id: string;
  script: PlayScript;
  event: PitchEvent;
  ball: NonNullable<ReturnType<typeof battedBallOf>>;
}

const actorOf = ({ actors }: PlayScript, role: string): ActorTrack =>
  actors.find((actor) => actor.role === role)!;
const whoDid = ({ actors }: PlayScript, motions: ReadonlySet<MotionName>): string[] =>
  actors
    .filter(({ segments }) => segments.some(({ motion }) => motions.has(motion)))
    .map(({ role }) => role);
const heldFrom = ({ ball }: PlayScript, by: string): number =>
  ball.find((b) => b.kind === "held" && b.by === by && b.hand === "glove")!.t0;

/** The game's own throwing error by an infielder. */
const isWild = ({ event, ball }: Pick<Play, "event" | "ball">): boolean =>
  event.result === "reached_on_error" &&
  ball.error?.kind === "throw" &&
  !ball.error.position.endsWith("F") &&
  ball.error.position === ball.fielder?.position;

const missesDive = (script: PlayScript, { missedDive }: Play["ball"]): boolean =>
  missedDive ? whoDid(script, DIVES).includes(missedDive.position) : false;

/** A home run that somebody on second or third has to wait for. */
const gone = ({ result, before }: PitchEvent): boolean =>
  result === "homerun" && before.outs < 2 && (!!before.baseLayout[1] || !!before.baseLayout[2]);

/** The first flight off the bat. */
const flyOf = (script: PlayScript) => {
  const flight = flightSpanAt(script.ball, contactOf(script));
  if (!flight) throw new Error("nothing hit");
  return flight;
};

/** Metres to either side that a fielder covers without a dive. */
const STEP = 1.5;
/** How close the ball comes to where somebody stood as it was hit. */
const closest = (script: PlayScript, role: string): number => {
  const contactAt = contactOf(script);
  const { at } = sampleRoot(actorOf(script, role), contactAt + 0.3);
  let near = Infinity;
  for (let t = contactAt; t < contactAt + 5; t += 0.02) {
    const ball = sampleBall(script, t);
    if (!ball) continue;
    const [x, , z] = ball;
    near = Math.min(near, distance(at, [x, z]));
  }
  return near;
};

/** Hit so far that whoever is on second goes back to the bag, caught or not. */
const deepEnough = (script: PlayScript): boolean => {
  const { to } = flyOf(script);
  return Math.hypot(to[0], to[2]) >= 95;
};

/** A fly to the outfield with somebody on third and less than two out. */
const highWithThird = ({ script, event }: Pick<Play, "script" | "event" | "ball">): boolean => {
  if (event.before.outs === 2 || !event.before.baseLayout[2] || event.result === "homerun")
    return false;
  const { t0, t1 } = flyOf(script);
  return t1 - t0 > UP && script.hit?.fielder?.endsWith("F") === true;
};

type Ball = Play["ball"];
/** Outfield balls fielded within this many metres of the fence count as at the wall. */
const NEAR_WALL = 2;
const fromWall = ({ fieldedAt }: Ball): number => {
  if (!fieldedAt) return Infinity;
  const [x, z] = recordedSpot(fieldedAt);
  return fenceDistance(Math.atan2(x, -z)) - Math.hypot(x, z);
};
const outfield = ({ fielder }: Ball): boolean => fielder?.position.endsWith("F") === true;
const onFirstOrSecond = ({ before }: PitchEvent): boolean =>
  !!(before.baseLayout[0] || before.baseLayout[1]);

/**
 * The kinds of play that the tests here are about, told apart by the event alone, and how many of
 * each are filmed.
 */
const KINDS: Record<string, [number, (event: PitchEvent, ball: Ball) => boolean]> = {
  dive: [4, (_, { effort }) => effort === "dive"],
  leap: [2, (_, { effort }) => effort === "leap"],
  wall: [3, (_, ball) => !!ball.effort && fromWall(ball) < NEAR_WALL],
  missed: [3, (_, { missedDive }) => !!missedDive],
  tagUp: [
    3,
    ({ moves, before }, ball) =>
      before.outs < 2 &&
      ball.caught &&
      outfield(ball) &&
      moves.some(({ from, to }) => from !== "batter" && from > 0 && to !== from),
  ],
  wild: [2, (event, ball) => isWild({ event, ball })],
  third: [
    3,
    ({ result, before }, ball) =>
      before.outs < 2 &&
      !!before.baseLayout[2] &&
      result !== "homerun" &&
      outfield(ball) &&
      ball.hangTime > UP,
  ],
  gone: [2, gone],
  onFirst: [
    1,
    ({ result, before }) => result === "homerun" && before.outs < 2 && !!before.baseLayout[0],
  ],
  twoOutHomer: [
    1,
    ({ result, before }) => result === "homerun" && before.outs === 2 && !!before.baseLayout[0],
  ],
  twoOutCatch: [
    2,
    (event, ball) =>
      event.before.outs === 2 && ball.caught && outfield(ball) && onFirstOrSecond(event),
  ],
  twoOutOn: [18, (event) => event.before.outs === 2 && onFirstOrSecond(event)],
  grounder: [28, ({ result }, ball) => result === "ground_out" && !outfield(ball)],
  // For the checks on who runs into whom, on balls that get through.
  hit: [8, ({ result }) => result === "single" || result === "double" || result === "triple"],
};

describe("catches, dives and tag-ups in picked plays of whole games", () => {
  const plays: Play[] = [];
  const taken = new Map<string, number>();
  const short = (kind: string): boolean => (taken.get(kind) ?? 0) < KINDS[kind][0];
  /** Whether a play is of a kind that there aren't enough of yet. */
  const wanted = (event: PlayEvent): boolean => {
    const ball = event.kind === "pitch" ? battedBallOf(event) : null;
    if (!ball || event.kind !== "pitch") return false;
    const kinds = Object.keys(KINDS).filter((kind) => KINDS[kind][1](event, ball));
    if (!kinds.some(short)) return false;
    for (const kind of kinds) taken.set(kind, (taken.get(kind) ?? 0) + 1);
    return true;
  };
  // A quarter of a game at a time: the limit on a step also has to hold on slow machines.
  for (let part = 0; part < 4 * MOST_GAMES; part++)
    beforeAll(() => {
      if (!Object.keys(KINDS).some(short)) return;
      const seed = FIRST + Math.floor(part / 4);
      const isNow = (i: number, { length }: { length: number }): boolean =>
        Math.floor((4 * i) / length) === part % 4;
      for (const script of filmPlaysOf(seed, (e, i, events) => isNow(i, events) && wanted(e))) {
        const event = script.event as PitchEvent;
        plays.push({ id: `${seed} #${event.seq}`, script, event, ball: battedBallOf(event)! });
      }
    });

  it("shows a dive or a leap when the game had one, and never otherwise", () => {
    let dives = 0;
    let leaps = 0;
    let missed = 0;
    for (const { id, script, ball } of plays) {
      const { effort, fielder, missedDive } = ball;
      const divers = whoDid(script, DIVES);
      if (effort === "dive") {
        expect(divers, id).toContain(fielder!.position);
        dives++;
      }
      for (const who of divers)
        expect([effort === "dive" && fielder?.position, missedDive?.position], id).toContain(who);
      // Not when the ball goes by within a step of them, or when they pick it up after all.
      if (missedDive && !divers.includes(missedDive.position)) {
        const who = missedDive.position;
        if (script.hit?.fielder !== who) expect(closest(script, who), id).toBeLessThan(STEP);
      } else if (missedDive) missed++;
      const leapers = whoDid(script, LEAPS);
      expect(leapers, id).toEqual(effort === "leap" ? [fielder!.position] : []);
      leaps += leapers.length;
    }
    expect(dives).toBeGreaterThan(3);
    expect(leaps).toBeGreaterThan(1);
    expect(missed).toBeGreaterThan(0);
  });

  it("catches the ball about where and when the game says, without anybody flying there", () => {
    for (const { id, script, ball, event } of plays) {
      // A fly that is dropped lands somewhere else.
      if (
        event.outs === 0 ||
        !ball.caught ||
        !ball.fielder?.position.endsWith("F") ||
        !ball.fieldedAt
      )
        continue;
      const who = ball.fielder.position;
      const t = heldFrom(script, who);
      const track = actorOf(script, who);
      const { at } = sampleRoot(track, t);
      // The ball, not the feet: a dive reaches a long way.
      const [x, , z] = flyOf(script).to;
      expect(distance([x, z], recordedSpot(ball.fieldedAt)), id).toBeLessThan(4.5);
      expect(distance(at, [x, z]), id).toBeLessThan(4);
      let fastest = 0;
      for (let s = t - ball.hangTime; s < t; s += 0.1)
        fastest = Math.max(fastest, sampleRoot(track, s).speed);
      expect(fastest, id).toBeLessThan(10);
    }
  });

  it("has a fielder at the wall lean on it and never go through it", () => {
    let seen = 0;
    for (const { id, script } of plays) {
      for (const role of whoDid(script, AT_WALL)) {
        const track = actorOf(script, role);
        const { t0, t1 } = track.segments.find(({ motion }) => AT_WALL.has(motion))!;
        const catchAt = heldFrom(script, role);
        for (let t = t0; t < t1; t += 1 / 30) {
          const { pose, root, scale } = sampleActor(track, t);
          for (const point of [pose.pelvis, pose.handL, pose.handR]) {
            const [x, , z] = toWorld(root, scale, point);
            const room = fenceDistance(Math.atan2(x, -z)) - Math.hypot(x, z);
            expect(room, `${id} at ${(t - t0).toFixed(2)}`).toBeGreaterThan(0);
            if (point === pose.pelvis && Math.abs(t - catchAt) < 0.05)
              expect(room, id).toBeLessThan(0.4);
          }
        }
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(1);
  });

  it("keeps a runner's foot on the bag until the catch, and sends them off at once", () => {
    let seen = 0;
    for (const { id, script, event } of plays) {
      for (const role of whoDid(script, new Set<MotionName>(["runner_tag_break"]))) {
        const track = actorOf(script, role);
        const waits = track.segments.find(({ motion }) => motion === "runner_tag")!;
        const contactAt = contactOf(script);
        // Or down on the grass, for whoever was on third.
        const caught = flyOf(script).t1;
        const base = (Number(role.at(-1)) - 1) as 0 | 1 | 2;
        // Nobody looks at a runner who only waits because the ball will be caught.
        const waitsForAll = base === 2 || (base === 1 && deepEnough(script));
        const bag = bagSpot(base);
        const foot = (t: number): number => {
          const { pose, root, scale } = sampleActor(track, t);
          const [x, , z] = toWorld(root, scale, solePoint(pose, "l"));
          return distance([x, z], bag);
        };
        for (let t = waits.t0 + 0.3; t <= caught; t += 0.1) expect(foot(t), id).toBeLessThan(0.22);
        expect(distance(sampleRoot(track, caught + 2).at, bag), id).toBeGreaterThan(7);
        // Seen on the way, not only at the end.
        const cuts = script.shots.filter((s) => s.kind === "runner" && s.subject === role);
        const lead = event.moves.filter(({ from, to }) => typeof from === "number" && to !== from);
        const after = cuts.filter((s) => s.t > caught);
        if (lead.length === 1 && event.outs > 0) expect(after[0].t - caught, id).toBeCloseTo(0.3);
        // And before it, waiting on the bag, when the ball is up long enough to look away.
        if (lead.length === 1 && caught - contactAt > 5)
          expect(cuts.length - after.length, id).toBe(waitsForAll ? 1 : 0);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(1);
  });

  it("keeps a runner on third on the bag under a high fly, however it ends", () => {
    let seen = 0;
    for (const { id, script, event, ball } of plays) {
      if (!highWithThird({ script, event, ball })) continue;
      const { speed, at } = sampleRoot(actorOf(script, "runner_3"), flyOf(script).t1 - 0.3);
      expect(speed, id).toBeLessThan(0.2);
      expect(distance(at, bagSpot(2)), id).toBeLessThan(1);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("looks at a runner on the bag under a home run just as under a fly that is caught", () => {
    let homers = 0;
    for (const { id, script, event } of plays) {
      const { result, before } = event;
      const base = before.baseLayout[2] ? 2 : 1;
      const deep = script.hit?.fielder?.endsWith("F") || result === "homerun";
      if (!deep || before.outs === 2 || !before.baseLayout[base]) continue;
      if (base === 1 && !deepEnough(script)) continue;
      const contactAt = contactOf(script);
      const up = flyOf(script).t1 - contactAt;
      if (up < 5) continue;
      const look = script.shots.find((s) => s.kind === "runner" && s.t > contactAt);
      expect(look?.subject, id).toBe(`runner_${base + 1}`);
      expect(look!.t - contactAt, id).toBeCloseTo(1.8);
      const { speed, at } = sampleRoot(actorOf(script, `runner_${base + 1}`), contactAt + 2.6);
      expect(speed, id).toBeLessThan(0.2);
      expect(distance(at, bagSpot(base)), id).toBeLessThan(1);
      if (result === "homerun") homers++;
    }
    expect(homers).toBeGreaterThan(0);
  });

  it("gives no home run away before it is gone, and cuts no shot short", () => {
    let held = 0;
    for (const { id, script, event } of plays) {
      const { result, before } = event;
      if (result !== "homerun") continue;
      const contactAt = contactOf(script);
      const shots = script.shots.filter(({ t }) => t > contactAt);
      for (const [i, { t }] of shots.slice(1, 4).entries())
        expect(t - shots[i].t, `${id} shot ${i}`).toBeGreaterThan(0.8);
      const first = script.actors.find(({ role }) => role === "runner_1");
      if (!before.baseLayout[0] || before.outs === 2 || !first) continue;
      const from = sampleRoot(first, contactAt).at;
      const gone = distance(sampleRoot(first, script.revealAt).at, from);
      expect(gone, id).toBeLessThan(4.5);
      held++;
    }
    expect(held).toBeGreaterThan(0);
  });

  it("has everybody run with two outs, whether the ball is gone, down or caught", () => {
    const seen = { homerun: 0, caught: 0 };
    for (const { id, script, event, ball } of plays) {
      const { result, before } = event;
      const homer = result === "homerun";
      const deep = homer || (ball.caught && script.hit?.fielder?.endsWith("F"));
      if (before.outs !== 2 || !deep) continue;
      const contactAt = contactOf(script);
      const until = homer ? script.revealAt : flyOf(script).t1;
      if (until - contactAt < 3) continue;
      for (const [base, on] of before.baseLayout.entries()) {
        if (!on) continue;
        const track = actorOf(script, `runner_${base + 1}`);
        for (let t = contactAt + 1.5; t < until; t += 0.1) {
          const { at, speed } = sampleRoot(track, t);
          // Whoever was on third may be over the plate by then.
          if (base === 2 && distance(at, bagSpot(3)) < 1) break;
          const when = `${id} ${track.role} ${(t - contactAt).toFixed(1)} s after contact`;
          expect(speed, when).toBeGreaterThan(5.4);
          // Any faster than under a home run would give away that it is none.
          if (base < 2) expect(speed, when).toBeLessThan(8.3);
        }
        seen[homer ? "homerun" : "caught"] += 1;
      }
    }
    expect(seen.homerun).toBeGreaterThan(0);
    expect(seen.caught).toBeGreaterThan(0);
  });

  it("sets off alike with two outs, however soon the ball is caught", () => {
    const speeds: { when: string; speed: number }[] = [];
    for (const { id, script, event } of plays) {
      if (event.before.outs !== 2) continue;
      const contactAt = contactOf(script);
      for (const base of [0, 1]) {
        if (!event.before.baseLayout[base]) continue;
        const track = actorOf(script, `runner_${base + 1}`);
        // Reactions differ a little; nobody may be so far ahead of the rest that it tells.
        const { speed } = sampleRoot(track, contactAt + 0.5);
        speeds.push({ when: `${id} ${track.role}`, speed });
      }
    }
    expect(speeds.length).toBeGreaterThan(20);
    expect(speeds.filter(({ speed }) => speed > 3.8)).toEqual([]);
  });

  it("keeps every outfielder who catches a fly this side of the wall", () => {
    for (const { id, script, event, ball } of plays) {
      const who = script.hit?.fielder;
      if (!who?.endsWith("F") || !ball.caught || event.outs === 0) continue;
      const caught = heldFrom(script, who);
      for (let t = caught - 1; t < caught + 2; t += 0.1) {
        const [x, z] = sampleRoot(actorOf(script, who), t).at;
        const room = fenceDistance(Math.atan2(x, -z)) - Math.hypot(x, z);
        expect(room, `${id} at ${(t - caught).toFixed(1)}`).toBeGreaterThan(0.1);
      }
    }
  });

  it("sends the first baseman straight after a throw that gets by him", () => {
    let seen = 0;
    for (const { id, script, event, ball } of plays) {
      if (!isWild({ event, ball })) continue;
      const loose = script.ball.find((b) => b.kind === "dead" && b.t0 > contactOf(script));
      if (!loose) continue;
      expect(loose.t1 - loose.t0, id).toBeLessThan(2.6);
      const chaser = script.ball.find((b) => b.kind === "held" && b.t0 >= loose.t1 - 0.01);
      if (chaser?.kind !== "held") continue;
      const early = loose.t0 + (loose.t1 - loose.t0) * 0.1;
      expect(sampleRoot(actorOf(script, chaser.by), early).speed, id).toBeGreaterThan(1);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("has no two fielders run through each other before the result", () => {
    const FIELDERS = ["P", "C", "1B", "2B", "SS", "3B", "LF", "CF", "RF"];
    for (const { id, script } of plays) {
      const tracks = script.actors.filter(({ role }) => FIELDERS.includes(role));
      for (let t = contactOf(script); t < script.revealAt; t += 0.1) {
        const spots = tracks.map((track) => sampleRoot(track, t).at);
        spots.forEach((a, i) =>
          spots.slice(i + 1).forEach((b, j) => {
            const gap = distance(a, b);
            if (gap < 0.5)
              throw new Error(
                `${id} ${tracks[i].role} ${tracks[i + 1 + j].role} ${gap.toFixed(2)} m apart, ${(t - contactOf(script)).toFixed(1)} s after contact`,
              );
          }),
        );
      }
    }
  });

  it("has no runner run into the fielder who has the ball, away from the bags", () => {
    for (const { id, script } of plays) {
      const who = script.hit?.fielder;
      if (!who || who.endsWith("F") || who === "C") continue;
      const fielder = actorOf(script, who);
      const runners = script.actors.filter(({ role }) => /^(batter|runner)/.test(role));
      for (let t = contactOf(script) + 0.3; t < script.revealAt; t += 0.05) {
        const { at } = sampleRoot(fielder, t);
        if (([0, 1, 2, 3] as const).some((bag) => distance(at, bagSpot(bag)) < 3)) continue;
        for (const runner of runners) {
          const { at: spot, speed } = sampleRoot(runner, t);
          if (speed < 1) continue;
          const gap = distance(at, spot);
          const when = `${(t - contactOf(script)).toFixed(1)} s after contact`;
          // Off his lead he has a step or two to get round the first baseman.
          const least = t < contactOf(script) + 1 ? 0.45 : 0.55;
          expect(gap, `${id} ${who} ${runner.role} ${when}`).toBeGreaterThan(least);
        }
      }
    }
  });

  // Gumlark, 2026-12-22: "a hit to third basement, then he got it, stood there for a second and
  // then threw it to first and missed getting the out".
  it("never has a fielder stand there holding the ball before a throw", () => {
    const MOVES = /^(run|jog|walk|sprint|field_|catcher_|bat_|runner_)/;
    const WAITS = /^field_(ready|watch)$/;
    let throws = 0;
    for (const { id, script } of plays) {
      const who = script.hit?.fielder;
      const contactAt = contactOf(script);
      const held = script.ball.find((b) => b.kind === "held" && b.by === who && b.t0 > contactAt);
      const thrown = held && script.ball.find((b) => b.kind === "flight" && b.t0 > held.t0);
      // Back to the pitcher once it is over is another matter.
      if (!who || !thrown || thrown.t0 > script.revealAt) continue;
      let idle = 0;
      for (let t = held.t0; t < thrown.t0; t += 0.05) {
        const motion = actorOf(script, who).segments.find(
          ({ t0, t1 }) => t0 <= t && t1 > t,
        )?.motion;
        if (!motion || !MOVES.test(motion) || WAITS.test(motion)) idle += 0.05;
      }
      expect(idle, `${id} ${who}`).toBeLessThan(0.45);
      throws++;
    }
    expect(throws).toBeGreaterThan(20);
  });

  it("lets nobody throw while still in the air or on the grass", () => {
    for (const { id, script } of plays) {
      for (const { role, segments } of script.actors) {
        segments.forEach(({ motion, t0, offset }, i) => {
          if (!DIVES.has(motion) && motion !== "field_wall_leap") return;
          const next = segments[i + 1];
          const { duration } = getMotionInfo(motion);
          expect(next.t0 - (t0 - offset), `${id} ${role}`).toBeGreaterThan(duration * 0.8);
        });
      }
    }
  });
});
