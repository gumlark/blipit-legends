import { distance, fenceDistance } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { flightSpanAt } from "@blipit/scene3d/timeline/flightSpan";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, RecordedStep } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { SAVED_SEEDS } from "@test/helpers/savedGames";
import { takeTurn } from "@test/helpers/takeTurn";

import { newFaults } from "../regressions/knownFaults.testHelper";
import { buildPlayScript } from "./buildScript";
import { bagSpot } from "./fielding";
import type { PlayScript } from "./playScript";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";

/** Gumlark, 2026-12-22: "No jumping at the wall to try to catch or anything? Diving catches?
 * Catch runner tagging up?" */
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

const DIVES: ReadonlySet<MotionName> = new Set(["field_dive", "field_layout"]);
/** Off the feet for a ball, in the air or sliding on the knees. */
const STRETCHED: ReadonlySet<MotionName> = new Set([...DIVES, "field_slide"]);
const LEAPS: ReadonlySet<MotionName> = new Set(["field_leap", "field_wall_leap"]);
const AT_WALL: ReadonlySet<MotionName> = new Set(["field_wall_catch", "field_wall_leap"]);
/** Games shown from start to end; of any more, only the rare plays are. */
const WHOLE = 8;
/** Seconds in the air from which a runner on third is back on the bag. */
const UP = 2.5;

interface Play {
  id: string;
  script: PlayScript;
  event: PitchEvent;
  ball: Fielded;
}

/** What the engine recorded about the first fielder to have the ball. */
interface Fielded {
  /** Null when nobody ever did. */
  by: string | null;
  effort: Extract<RecordedStep, { type: "fielded" }>["effort"] | null;
  caught: boolean;
  /** Who went for it at full stretch and came up empty, or let it get away. */
  missed: string[];
  /** Whoever went down for it at any time: on the knees, or flat out. */
  down: string[];
  /** Who threw it away. */
  wild: string | null;
}

const fieldedIn = ({ actors }: PlayScript, { recorded }: PitchEvent): Fielded => {
  const steps = recorded?.steps ?? [];
  const roleOf = (id: string) => actors.find(({ playerId }) => playerId === id)!.role;
  const first = steps.find((step) => step.type === "fielded");
  const wild = steps.find((step) => step.type === "misplayed" && step.how === "throw");
  return {
    by: first ? roleOf(first.by) : null,
    effort: first?.effort ?? null,
    caught: first?.inAir ?? false,
    missed: steps.flatMap((step) =>
      (step.type === "missed" && step.how === "dive") ||
      (step.type === "misplayed" && step.how === "drop" && step.effort === "dive")
        ? [roleOf(step.by)]
        : [],
    ),
    down: steps.flatMap((step) =>
      (step.type === "fielded" || step.type === "missed" || step.type === "misplayed") && step.skid
        ? [roleOf(step.by)]
        : [],
    ),
    wild: wild?.type === "misplayed" ? roleOf(wild.by) : null,
  };
};

const actorOf = ({ actors }: PlayScript, role: string): ActorTrack =>
  actors.find((actor) => actor.role === role)!;
const whoDid = ({ actors }: PlayScript, motions: ReadonlySet<MotionName>): string[] =>
  actors
    .filter(({ segments }) => segments.some(({ motion }) => motions.has(motion)))
    .map(({ role }) => role);
const heldFrom = ({ ball }: PlayScript, by: string): number =>
  ball.find((b) => b.kind === "held" && b.by === by && b.hand === "glove")!.t0;

const isRare = ({ recorded, result, before, outs, moves }: PitchEvent): boolean => {
  if (result === "homerun") return before.baseLayout.some(Boolean);
  if (outs && moves.some(({ from, to }) => from === 2 && to === "home")) return true;
  return (recorded?.steps ?? []).some(
    (step) =>
      step.type === "missed" ||
      step.type === "misplayed" ||
      (step.type === "fielded" && (step.effort === "dive" || step.effort === "leap")),
  );
};

/** The first flight off the bat. */
const flyOf = (script: PlayScript) => {
  const flight = flightSpanAt(script.ball, contactOf(script));
  if (!flight) throw new Error("nothing hit");
  return flight;
};

/** The plays that fail a check, each with the first thing that is wrong in it. */
const faultsIn = (plays: Play[], check: (play: Play) => void): string[] =>
  plays.flatMap((play) => {
    try {
      check(play);
      return [];
    } catch (error) {
      return [`${play.id} ${(error as Error).message.split("\n")[0]}`];
    }
  });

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

describe("catches, dives and tag-ups over whole games", () => {
  const plays: Play[] = [];
  beforeAll(async () => {
    for (const [game, seed] of SAVED_SEEDS.entries()) {
      let stage: Stage | null = null;
      for (const event of playGame(seed).events) {
        if (game >= WHOLE && !(event.kind === "pitch" && isRare(event))) continue;
        await takeTurn();
        const script = buildPlayScript(event, { stage, pacing: "realistic" });
        stage = game < WHOLE ? stageAfter(script) : null;
        if (event.kind !== "pitch" || !event.contact || event.contact === "bunt") continue;
        plays.push({ id: `${seed}#${event.seq}`, script, event, ball: fieldedIn(script, event) });
      }
    }
  });

  it("shows a dive or a leap when the game had one, and never otherwise", () => {
    let [dives, leaps, missed] = [0, 0, 0];
    const wrong: string[] = [];
    for (const { id, script, ball } of plays) {
      const dived = [...ball.missed, ...(ball.effort === "dive" ? [ball.by!] : [])];
      const shown = whoDid(script, STRETCHED);
      // A ball on the far side can also be taken backhanded, reaching across.
      const reached = whoDid(script, new Set<MotionName>(["field_backhand"]));
      for (const role of dived.filter((who) => !shown.includes(who) && !reached.includes(who)))
        wrong.push(`${id} ${role} dives in the game only`);
      for (const role of shown.filter((who) => !dived.includes(who) && !ball.down.includes(who)))
        wrong.push(`${id} ${role} dives in the picture only`);
      const leapt = ball.effort === "leap" ? ball.by : null;
      const leapers = whoDid(script, LEAPS);
      if (leapt && !leapers.includes(leapt)) wrong.push(`${id} ${leapt} leaps in the game only`);
      for (const role of leapers.filter((who) => who !== leapt))
        wrong.push(`${id} ${role} leaps in the picture only`);
      if (ball.effort === "dive") dives++;
      if (leapt) leaps++;
      missed += ball.missed.length;
    }
    expect(newFaults("dives and leaps", wrong)).toEqual([]);
    expect(dives).toBeGreaterThan(3);
    expect(leaps).toBeGreaterThan(1);
    expect(missed).toBeGreaterThan(0);
  });

  it("catches the ball about where and when the game says, without anybody flying there", () => {
    const wrong = faultsIn(plays, ({ id, script, ball, event }) => {
      if (event.outs === 0 || !ball.caught || !ball.by?.endsWith("F")) return;
      const t = heldFrom(script, ball.by);
      const track = actorOf(script, ball.by);
      const { at } = sampleRoot(track, t);
      // The ball, not the feet: a dive reaches a long way.
      const { t0, to } = flyOf(script);
      expect(distance(at, [to[0], to[2]]), id).toBeLessThan(4);
      let fastest = 0;
      for (let s = t0; s < t; s += 0.1) fastest = Math.max(fastest, sampleRoot(track, s).speed);
      expect(fastest, id).toBeLessThan(10);
    });
    expect(newFaults("catches", wrong)).toEqual([]);
  });

  it("has a fielder at the wall lean on it and never go through it", () => {
    let seen = 0;
    const wrong = faultsIn(plays, ({ id, script }) => {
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
    });
    if (!seen) wrong.push("nobody ever goes up at the wall");
    expect(newFaults("at the wall", wrong)).toEqual([]);
  });

  it("keeps a runner's foot on the bag until the catch, and sends them off at once", () => {
    let seen = 0;
    const wrong = faultsIn(plays, ({ id, script, event }) => {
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
    });
    if (!seen) wrong.push("nobody is ever drawn waiting on the bag to tag up");
    expect(newFaults("tags up", wrong)).toEqual([]);
  });

  it("keeps a runner on third on the bag under a high fly, however it ends", () => {
    let seen = 0;
    const wrong = faultsIn(plays, ({ id, script, event, ball }) => {
      if (!highWithThird({ script, event, ball })) return;
      const { speed, at } = sampleRoot(actorOf(script, "runner_3"), flyOf(script).t1 - 0.3);
      expect(speed, id).toBeLessThan(0.2);
      expect(distance(at, bagSpot(2)), id).toBeLessThan(1);
      seen++;
    });
    expect(newFaults("third under a fly", wrong)).toEqual([]);
    expect(seen).toBeGreaterThan(0);
  });

  it("looks at a runner on the bag under a home run just as under a fly that is caught", () => {
    let homers = 0;
    const wrong = faultsIn(plays, ({ id, script, event }) => {
      const { result, before } = event;
      const base = before.baseLayout[2] ? 2 : 1;
      const deep = script.hit?.fielder?.endsWith("F") || result === "homerun";
      if (!deep || before.outs === 2 || !before.baseLayout[base]) return;
      if (base === 1 && !deepEnough(script)) return;
      const contactAt = contactOf(script);
      const up = flyOf(script).t1 - contactAt;
      if (up < 5) return;
      const look = script.shots.find((s) => s.kind === "runner" && s.t > contactAt);
      expect(look?.subject, id).toBe(`runner_${base + 1}`);
      expect(look!.t - contactAt, id).toBeCloseTo(1.8);
      const { speed, at } = sampleRoot(actorOf(script, `runner_${base + 1}`), contactAt + 2.6);
      expect(speed, id).toBeLessThan(0.2);
      expect(distance(at, bagSpot(base)), id).toBeLessThan(1);
      if (result === "homerun") homers++;
    });
    expect(newFaults("looks at a waiting runner", wrong)).toEqual([]);
    expect(homers).toBeGreaterThan(0);
  });

  it("gives no home run away before it is gone, and cuts no shot short", () => {
    let held = 0;
    const wrong = faultsIn(plays, ({ id, script, event }) => {
      const { result, before } = event;
      if (result !== "homerun") return;
      const contactAt = contactOf(script);
      const shots = script.shots.filter(({ t }) => t > contactAt);
      for (const [i, { t }] of shots.slice(1, 4).entries())
        expect(t - shots[i].t, `${id} shot ${i}`).toBeGreaterThan(0.8);
      const first = script.actors.find(({ role }) => role === "runner_1");
      if (!before.baseLayout[0] || before.outs === 2 || !first) return;
      const from = sampleRoot(first, contactAt).at;
      const gone = distance(sampleRoot(first, script.revealAt).at, from);
      expect(gone, id).toBeLessThan(4.5);
      held++;
    });
    expect(newFaults("gives a home run away", wrong)).toEqual([]);
    expect(held).toBeGreaterThan(0);
  });

  it("has everybody run with two outs, whether the ball is gone, down or caught", () => {
    const seen = { homerun: 0, caught: 0 };
    const wrong = faultsIn(plays, ({ id, script, event, ball }) => {
      const { result, before } = event;
      const homer = result === "homerun";
      const deep = homer || (ball.caught && script.hit?.fielder?.endsWith("F"));
      if (before.outs !== 2 || !deep) return;
      const contactAt = contactOf(script);
      const until = homer ? script.revealAt : flyOf(script).t1;
      if (until - contactAt < 3) return;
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
    });
    expect(newFaults("runs with two outs", wrong)).toEqual([]);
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
    const wrong = faultsIn(plays, ({ id, script, event, ball }) => {
      const who = script.hit?.fielder;
      if (!who?.endsWith("F") || !ball.caught || event.outs === 0) return;
      const caught = heldFrom(script, who);
      for (let t = caught - 1; t < caught + 2; t += 0.1) {
        const [x, z] = sampleRoot(actorOf(script, who), t).at;
        const room = fenceDistance(Math.atan2(x, -z)) - Math.hypot(x, z);
        expect(room, `${id} at ${(t - caught).toFixed(1)}`).toBeGreaterThan(0.1);
      }
    });
    expect(newFaults("outfielder at the wall", wrong)).toEqual([]);
  });

  it("sends the first baseman straight after a throw that gets by him", () => {
    let seen = 0;
    const wrong = faultsIn(plays, ({ id, script, event, ball }) => {
      if (event.result !== "reached_on_error" || !ball.wild || ball.wild.endsWith("F")) return;
      const loose = script.ball.find((b) => b.kind === "dead" && b.t0 > contactOf(script));
      if (!loose) return;
      expect(loose.t1 - loose.t0, id).toBeLessThan(2.6);
      const chaser = script.ball.find((b) => b.kind === "held" && b.t0 >= loose.t1 - 0.01);
      if (chaser?.kind !== "held") return;
      const early = loose.t0 + (loose.t1 - loose.t0) * 0.1;
      expect(sampleRoot(actorOf(script, chaser.by), early).speed, id).toBeGreaterThan(1);
      seen++;
    });
    if (!seen) wrong.push("nobody ever chases a throw that gets by");
    expect(newFaults("chases a wild throw", wrong)).toEqual([]);
  });

  it("has no two fielders run through each other before the result", () => {
    const FIELDERS = ["P", "C", "1B", "2B", "SS", "3B", "LF", "CF", "RF"];
    const wrong = faultsIn(plays, ({ id, script }) => {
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
    });
    expect(newFaults("fielders through each other", wrong)).toEqual([]);
  });

  it("has no runner run into the fielder who has the ball, away from the bags", () => {
    const wrong = faultsIn(plays, ({ id, script }) => {
      const who = script.hit?.fielder;
      if (!who || who.endsWith("F") || who === "C") return;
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
    });
    expect(newFaults("runner into the fielder with the ball", wrong)).toEqual([]);
  });

  // Gumlark, 2026-12-22: "a hit to third basement, then he got it, stood there for a second and
  // then threw it to first and missed getting the out".
  it("never has a fielder stand there holding the ball before a throw", () => {
    const MOVES = /^(run|jog|walk|sprint|field_|catcher_|bat_|runner_)/;
    const WAITS = /^field_(ready|watch)$/;
    let throws = 0;
    const wrong = faultsIn(plays, ({ id, script }) => {
      const who = script.hit?.fielder;
      const contactAt = contactOf(script);
      const held = script.ball.find((b) => b.kind === "held" && b.by === who && b.t0 > contactAt);
      const thrown = held && script.ball.find((b) => b.kind === "flight" && b.t0 > held.t0);
      // Back to the pitcher once it is over is another matter.
      if (!who || !thrown || thrown.t0 > script.revealAt) return;
      let idle = 0;
      for (let t = held.t0; t < thrown.t0; t += 0.05) {
        const motion = actorOf(script, who).segments.find(
          ({ t0, t1 }) => t0 <= t && t1 > t,
        )?.motion;
        if (!motion || !MOVES.test(motion) || WAITS.test(motion)) idle += 0.05;
      }
      expect(idle, `${id} ${who}`).toBeLessThan(0.45);
      throws++;
    });
    expect(newFaults("stands there with the ball", wrong)).toEqual([]);
    expect(throws).toBeGreaterThan(20);
  });

  it("lets nobody throw while still in the air or on the grass", () => {
    const wrong = faultsIn(plays, ({ id, script }) => {
      for (const { role, segments } of script.actors) {
        segments.forEach(({ motion, t0, offset }, i) => {
          if (!DIVES.has(motion) && motion !== "field_wall_leap") return;
          const next = segments[i + 1];
          const { duration } = getMotionInfo(motion);
          expect(next.t0 - (t0 - offset), `${id} ${role}`).toBeGreaterThan(duration * 0.8);
        });
      }
    });
    expect(newFaults("throws from the grass", wrong)).toEqual([]);
  });
});
