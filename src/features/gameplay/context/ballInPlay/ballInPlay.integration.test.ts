/** Large samples of balls in play, with paired seeds for each comparison. */
import { Hit } from "@shared/constants/hitTypes";
import { join } from "path";
import { describe, expect, it } from "vitest";

import type { BattedBallType } from "../pitchSimulation";
import { CONTACTS, makeDefense, makeInput, situation } from "./ballInPlay.testHelper";
import { describePlay } from "./describePlay";
import { distanceToBase, isWarningTrack } from "./field";
import type { LaunchOptions } from "./launch";
import { launchBall } from "./launch";
import { createStream } from "./playRng";
import type { BallInPlayInput, PlayResult } from "./resolveBallInPlay";
import { resolveBallInPlay } from "./resolveBallInPlay";

const SAMPLE = 1500;

/** Every ball that was hit so far, so that no test hits the same ones again. */
const hitSoFar = new Map<string, PlayResult[]>();

/** The same balls, hit in a different situation. */
const playMany = (
  overrides: Partial<BallInPlayInput>,
  contacts = CONTACTS,
  plays = SAMPLE,
): PlayResult[] => {
  const key = JSON.stringify([overrides, contacts]);
  const sample = hitSoFar.get(key) ?? [];
  hitSoFar.set(key, sample);
  for (let i = sample.length; i < plays; i++)
    sample.push(
      resolveBallInPlay(
        makeInput({
          contact: contacts[i % contacts.length],
          playSeed: i * 7919 + 13,
          ...overrides,
        }),
      ),
    );
  return sample.slice(0, plays);
};

const count = (plays: PlayResult[], wanted: (play: PlayResult) => boolean): number =>
  plays.filter(wanted).length;

const isHit = (play: PlayResult): boolean => play.hit !== null;

describe("where the ball goes", () => {
  const meanAngle = (overrides: Partial<LaunchOptions>): number => {
    let total = 0;
    for (let i = 0; i < SAMPLE; i++) {
      total += launchBall(
        {
          contact: "hard_grounder",
          batterSide: "R",
          batterPowerMod: 0,
          pitcherVelocityMod: 0,
          strategy: "balanced",
          ...overrides,
        },
        createStream(i),
      ).angle;
    }
    return total / SAMPLE;
  };

  it("right-handers pull toward left field and left-handers toward right", () => {
    expect(meanAngle({ batterSide: "R" })).toBeLessThan(-5);
    expect(meanAngle({ batterSide: "L" })).toBeGreaterThan(5);
  });

  it("power hitters pull more, and contact swings use the whole field", () => {
    expect(meanAngle({ batterPowerMod: 20 })).toBeLessThan(meanAngle({}));
    expect(meanAngle({ strategy: "contact" })).toBeGreaterThan(meanAngle({}));
  });

  it("batters are late on fastballs and early on changeups", () => {
    const fastball = meanAngle({ pitch: { pitchType: "fastball" } });
    expect(meanAngle({ pitch: { pitchType: "changeup" } })).toBeLessThan(fastball - 3);
  });

  it("inside pitches are pulled and outside pitches go the other way", () => {
    // Inside to a right-hander is the third-base side.
    const inside = meanAngle({ pitch: { location: { x: -0.8, y: 0 } } });
    const outside = meanAngle({ pitch: { location: { x: 0.8, y: 0 } } });
    expect(inside).toBeLessThan(outside - 6);
    const leftyInside = meanAngle({ batterSide: "L", pitch: { location: { x: 0.8, y: 0 } } });
    const leftyOutside = meanAngle({ batterSide: "L", pitch: { location: { x: -0.8, y: 0 } } });
    expect(leftyInside).toBeGreaterThan(leftyOutside + 6);
  });
});

describe("how it flies", () => {
  it("time only moves forward along the path", () => {
    for (const { flight } of playMany({}).slice(0, 300)) {
      flight.path.forEach((point, i) => {
        if (i > 0) expect(point.t).toBeGreaterThanOrEqual(flight.path[i - 1].t);
      });
    }
  });
});

describe("who fields the ball", () => {
  const plays = playMany({}, CONTACTS, 6000);
  const fieldedBy = (position: string, outcome: string) =>
    count(plays, (p) => p.outcome === outcome && p.fielded?.fielder.position === position);

  it("the middle infielders share the pop-ups", () => {
    const [short, second] = [fieldedBy("SS", "fly_out"), fieldedBy("2B", "fly_out")];
    expect(second).toBeGreaterThan(short * 0.6);
    expect(short).toBeGreaterThan(second * 0.6);
  });

  it("the pitcher makes far fewer ground outs than any infielder", () => {
    for (const position of ["1B", "2B", "3B", "SS"]) {
      expect(fieldedBy("P", "ground_out")).toBeLessThan(fieldedBy(position, "ground_out") * 0.6);
    }
  });
});

describe("players' ratings decide plays", () => {
  it("better gloves make fewer errors and allow fewer hits", () => {
    const good = playMany({ defense: makeDefense({ fielding: 85 }) });
    const bad = playMany({ defense: makeDefense({ fielding: 35 }) });
    const errors = (plays: PlayResult[]) => count(plays, (p) => p.error !== null);
    expect(errors(bad)).toBeGreaterThan(errors(good) * 2);
    expect(count(good, isHit)).toBeLessThan(count(bad, isHit));
  });

  it("faster fielders allow fewer hits", () => {
    const fast = playMany({ defense: makeDefense({ speedMod: 20 }) });
    const slow = playMany({ defense: makeDefense({ speedMod: -20 }) });
    expect(count(fast, isHit)).toBeLessThan(count(slow, isHit));
  });

  it("power hitters hit more home runs", () => {
    const homers = (batterPowerMod: number) =>
      count(playMany({ batterPowerMod }, ["deep_fly"]), (p) => p.hit === Hit.Homerun);
    expect(homers(20)).toBeGreaterThan(homers(-20) * 1.15);
  });

  it("fast batters beat out more grounders and stretch more triples", () => {
    const run = (sprint: number) => playMany({ batter: { id: "batter", from: 0, sprint } });
    const [fast, slow] = [run(30), run(24.5)];
    const infieldHits = (plays: PlayResult[]) =>
      count(
        plays,
        (p) => isHit(p) && p.fielded !== null && !p.fielded.fielder.position.endsWith("F"),
      );
    const triples = (plays: PlayResult[]) => count(plays, (p) => p.hit === Hit.Triple);
    expect(infieldHits(fast)).toBeGreaterThan(infieldHits(slow));
    expect(triples(fast)).toBeGreaterThan(triples(slow));
  });

  it("aggressive runners score from second on a single more often than patient ones", () => {
    const runners = [{ id: "r2", from: 2 as const, sprint: 27 }];
    const scored = (strategy: "aggressive" | "patient") =>
      count(
        playMany({ strategy, runners }, ["line_drive"]),
        (p) => p.hit === Hit.Single && p.moves[0].to === 4,
      );
    expect(scored("aggressive")).toBeGreaterThan(scored("patient"));
  });
});

describe("scoring rules", () => {
  const bases = (...from: Array<1 | 2 | 3>) =>
    from.map((base) => ({ id: `r${base}`, from: base, sprint: 27 }));

  const find = (
    overrides: Partial<BallInPlayInput>,
    contacts: BattedBallType[],
    wanted: (play: PlayResult) => boolean,
  ): PlayResult => {
    const play = playMany(overrides, contacts, 4000).find(wanted);
    if (!play) throw new Error("No such play in the sample");
    return play;
  };

  it("infield fly: the batter is out and the runners stay, with fewer than two outs", () => {
    const play = find({ runners: bases(1, 2) }, ["pop_up"], (p) => p.infieldFly);
    expect(play.outsRecorded).toBe(1);
    expect(play.moves.slice(0, 2).map((m) => m.to)).toEqual([2, 1]);
    const never = (overrides: Partial<BallInPlayInput>) =>
      count(playMany(overrides, ["pop_up"]), (p) => p.infieldFly);
    expect(never({ runners: bases(1, 2), outs: 2 })).toBe(0);
    expect(never({ runners: bases(1) })).toBe(0);
    expect(never({ runners: bases(2, 3) })).toBe(0);
  });

  it("only a ball that reaches the warning track can hop the wall", () => {
    const hops = playMany({}, ["line_drive", "deep_fly"], 6000).filter((p) => p.groundRule);
    expect(hops.length).toBeGreaterThan(5);
    for (const { fielded, launch } of hops) {
      const { x, y } = fielded!.spot;
      expect(isWarningTrack(launch.angle, Math.hypot(x, y))).toBe(true);
    }
  });

  it("a first baseman who takes it to the bag alone never throws it away", () => {
    const throws = playMany({ defense: makeDefense({ fielding: 0 }) }, ["hard_grounder"], 6000)
      .filter((p) => p.error?.kind === "throw")
      .map((p) => p.fielded!);
    expect(throws.length).toBeGreaterThan(20);
    for (const { fielder, spot } of throws) {
      if (fielder.position === "1B") expect(distanceToBase(spot, 1)).toBeGreaterThan(8);
    }
  });

  it("ground-rule double: everyone gets exactly two bases", () => {
    const play = find({ runners: bases(1) }, ["line_drive", "deep_fly"], (p) => p.groundRule);
    expect(play.hit).toBe(Hit.Double);
    expect(play.moves.map((m) => m.to)).toEqual([3, 2]);
    expect(play.rbi).toBe(0);
  });

  it("no RBI on a double play", () => {
    const play = find(
      { runners: bases(1, 3) },
      ["hard_grounder", "weak_grounder"],
      (p) => p.outcome === "double_play" && p.moves[0].to === 4,
    );
    expect(play.rbi).toBe(0);
  });

  it("no sacrifice fly with two outs", () => {
    expect(count(playMany({ runners: bases(3), outs: 2 }, ["deep_fly"]), (p) => p.isSacFly)).toBe(
      0,
    );
  });

  it("a runner who only scores because of a wild throw is unearned and drives in nobody", () => {
    const play = find(
      { runners: bases(2), outs: 2 },
      ["weak_grounder", "hard_grounder"],
      (p) => p.error?.kind === "throw" && p.moves[0].to === 4,
    );
    expect(play).toMatchObject({ outcome: "reached_on_error", hit: null, rbi: 0, outsLost: 1 });
    expect(play.unearnedFrom).toEqual([2]);
  });

  it("no two runners ever end up on one base, or pass each other", () => {
    const layouts = [bases(1), bases(2), bases(3), bases(1, 2), bases(1, 3), bases(2, 3)];
    for (const runners of [...layouts, bases(1, 2, 3)]) {
      for (const outs of [0, 1, 2]) {
        for (const play of playMany({ runners, outs }, CONTACTS, 200)) {
          expect(outs + play.outsRecorded).toBeLessThanOrEqual(3);
          // Nobody's base matters once the side is out.
          if (outs + play.outsRecorded === 3) continue;
          const safe = play.moves.flatMap((m) => (m.to === "out" ? [] : [m.to]));
          // Lead runner first, so bases go down, except that several can score.
          safe.forEach((to, i) => {
            if (i > 0) expect(to < safe[i - 1] || safe[i - 1] === 4).toBe(true);
          });
          for (const move of play.moves) {
            if (move.to !== "out") expect(move.to).toBeGreaterThanOrEqual(Math.max(1, move.from));
          }
        }
      }
    }
  });
});

describe("the call", () => {
  const nameOf = (id: string) => `Name-${id}`;

  it("is short enough to say, for every kind of play", () => {
    const outcomes = new Set<string>();
    for (const outs of [0, 1, 2]) {
      const runners = [
        { id: "r1", from: 1 as const, sprint: 27 },
        { id: "r2", from: 2 as const, sprint: 27 },
      ];
      for (const play of playMany({ outs, runners }, CONTACTS, 1500)) {
        outcomes.add(play.outcome);
        const lines = describePlay(play, nameOf);
        expect(lines.length).toBeLessThanOrEqual(2);
        if (play.error) expect(lines.length).toBe(2);
        for (const line of lines) {
          expect(line).not.toMatch(/undefined|NaN/);
          expect(line.split(" ").length).toBeLessThanOrEqual(14);
        }
      }
    }
    expect(outcomes.size).toBe(7);
  });

  it("mentions a runner who takes an extra base", () => {
    const from = (base: 1 | 2 | 3) => ({ runners: [{ id: "r", from: base, sprint: 29 }] });
    const sayFor = (overrides: Partial<BallInPlayInput>, wanted: (p: PlayResult) => boolean) =>
      describePlay(playMany(overrides).find(wanted)!, nameOf)[1];
    const took = (play: PlayResult, outcome: string, to: number) =>
      play.outcome === outcome && !play.error && play.moves[0].to === to;
    expect(sayFor(from(1), (p) => took(p, "hit", 3) && p.hit === Hit.Single)).toMatch(
      /first to third/,
    );
    expect(sayFor(from(2), (p) => took(p, "fly_out", 3))).toMatch(/tags and takes third/);
    expect(sayFor(from(3), (p) => took(p, "fly_out", 4))).toBe("Sacrifice fly.");
    const both = { runners: [...from(3).runners, { id: "r2", from: 2 as const, sprint: 29 }] };
    expect(sayFor(both, (p) => took(p, "fly_out", 4) && p.moves[1].to === 3)).toMatch(
      /other runner takes third/,
    );
  });

  it("calls a ball what a fan would", () => {
    const plays = playMany({}, CONTACTS, 6000);
    const say = (wanted: (p: PlayResult) => boolean) =>
      plays.filter(wanted).map((p) => describePlay(p, nameOf).join(" "));
    const infield = (p: PlayResult) => !p.fielded?.fielder.position.endsWith("F");
    const groundOuts = say((p) => p.outcome === "ground_out");
    expect(groundOuts.length).toBeGreaterThan(100);
    expect(groundOuts.filter((line) => /line drive/i.test(line))).toEqual([]);
    const bloops = say((p) => p.outcome === "hit" && infield(p) && p.launch.launchAngle >= 24);
    expect(bloops.length).toBeGreaterThan(0);
    expect(bloops.filter((line) => /infield single/i.test(line))).toEqual([]);
    const alone = say((p) => p.outcome === "hit" && p.error !== null);
    expect(alone.length).toBeGreaterThan(0);
    expect(alone.filter((line) => /everyone/.test(line))).toEqual([]);
  });

  it("names the base where the lead runner is out", () => {
    const runners = [{ id: "r", from: 1 as const, sprint: 27 }];
    const play = playMany({ runners }).find((p) => p.outcome === "fielders_choice")!;
    expect(describePlay(play, nameOf)[0]).toMatch(/gets the runner at second/);
  });

  it("uses the position when nobody knows the fielder's name", () => {
    const play = playMany({}, ["medium_fly"]).find((p) => p.outcome === "fly_out")!;
    expect(describePlay(play, () => undefined)[0]).toMatch(
      /the \w+( \w+)? ?(fielder|baseman)|fly/i,
    );
  });
});
