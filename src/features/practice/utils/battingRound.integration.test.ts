import "fake-indexeddb/auto";

import { isLanding } from "@blipit/broadcast/timeline/ballLands";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { batSweetSpot, jointsOf } from "@blipit/scene3d/motion";
import {
  holdsBat,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { hitTheFoulPole } from "@test/helpers/foulPole";

import { BattingRound, type Outcome } from "./battingRound";
import { standsOf } from "./battingView";
import { forgivingAt, SLOWER } from "./ladder";
import { LOFT } from "./words";

const FRAME = 1 / 60;
let game: ReturnType<typeof practiceGame>;
beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});

const newRound = (forgiving = { timing: 1, read: 1 }, slower = 3.5, players = game) => {
  const outcomes: Outcome[] = [];
  const round = new BattingRound({
    game: () => players,
    choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
    slower: () => slower,
    forgiving: () => forgiving,
    onSettled: (outcome) => outcomes.push(outcome),
  });
  return { round, outcomes };
};
const run = (round: BattingRound, until: () => boolean) => {
  let seconds = 0;
  for (; !until() && seconds < 60; seconds += FRAME) round.advance(FRAME);
  return seconds;
};
/** Taps so that the bat gets to the ball `off` seconds after it does, as the batter sees it. */
const swingAt = (round: BattingRound, off = 0) => {
  const { release, plate } = round.picture;
  run(round, () => round.time >= release);
  const flight = (plate - release) * 3.5;
  for (let t = 0; t < flight - 0.015 + off; t += FRAME) round.advance(FRAME);
  return round.swing({ since: 0 });
};

describe("batting practice", () => {
  it.each(["R", "L"] as const)(
    "never lets anybody jump between pitches, batting %s",
    async (hand) => {
      const view = startEngineGame().view();
      const hands = view.handednessByTeam.map((team, i) =>
        Object.fromEntries(
          [...Object.keys(team), ...(view.lineupOrder[i] ?? [])].map((id) => [id, hand]),
        ),
      ) as typeof view.handednessByTeam;
      const players = practiceGame(
        { ...view, handednessByTeam: hands },
        7,
        await loadGamePhysics(),
      );
      const { round } = newRound(undefined, undefined, players);
      expect(standsOf(round.picture.script)).toBe(hand === "R" ? -1 : 1);
      const batter = () => round.picture.script.actors.find((actor) => actor.role === "batter")!;
      const joints = (role: "P" | "batter") => {
        const track = round.picture.script.actors.find((actor) => actor.role === role)!;
        const { root, scale, pose } = sampleActor(track, round.time);
        return Object.values(jointsOf(pose)).map((at) => toWorld(root, scale, at));
      };
      /** Where a bat a metre long ends, seen from the hands. */
      const bat = () => {
        const { root, pose } = sampleActor(batter(), round.time);
        return toWorld({ ...root, at: [0, 0] }, 1, pose.batDir ?? [0, 0, 0]);
      };
      const all = () => [...joints("P"), ...joints("batter"), bat()];
      let was = all();
      for (let number = 1; number < 5; number++) {
        for (let isLast = false; !isLast; ) {
          const { release, plate } = round.picture;
          // Missed by a lot, let go, hit.
          if (number === 1 && round.time > release) round.swing({ since: 0 });
          if (number === 3 && round.time > plate - 0.03) round.swing({ since: 0 });
          // Tapped away as soon as it can be, or left to end by itself.
          if (number % 2 === 0 || number === 3) round.skip();
          isLast = round.isOver;
          if (isLast) round.next();
          else round.advance(FRAME);
          expect(holdsBat(batter(), round.time)).toBe(true);
          const is = all();
          const moved = is.map((at, i) => Math.hypot(...at.map((v, n) => v - was[i]![n]!)));
          // A swing and a throw are quicker than anything in between.
          const isBetween = round.time < release - 0.2 || round.time > plate + 0.5;
          if (isBetween || isLast) {
            const limit = isLast ? 2 : 16;
            expect(Math.max(...moved) / FRAME, `pitch ${number}`).toBeLessThan(limit);
          }
          was = is;
        }
      }
    },
  );

  it.each([0, 4, SLOWER.length - 1])(
    "leaves three seconds to read what came of a pitch before the next windup, at level %i",
    (level) => {
      const { round, outcomes } = newRound(forgivingAt(level), SLOWER[level]!);
      const seen = new Set<string>();
      // Hit, missed, let go.
      for (const early of [0.1, 0.09, 0.4, null, 0.11, 0]) {
        const before = outcomes.length;
        if (early !== null) {
          run(round, () => round.canSwing && round.time > round.picture.plate - early);
          round.swing({ since: 0 });
        }
        run(round, () => outcomes.length > before);
        seen.add(outcomes.at(-1)!.event.outcome);
        const rest = run(round, () => round.isOver);
        round.next();
        expect(rest + run(round, () => round.time >= round.windsUpAt)).toBeGreaterThan(3);
        expect(round.waiting).toBe(true);
      }
      expect(seen.size).toBeGreaterThan(1);
    },
  );

  it("lets every hit that no net stops be heard as it comes down, and never before", () => {
    const { round } = newRound(forgivingAt(0));
    let open = 0;
    for (let i = 0; i < 12; i++, round.next()) {
      swingAt(round, 0);
      run(round, () => !round.isSwinging);
      const { hitAt } = round;
      if (hitAt === null || round.picture.stop) continue;
      open++;
      const landings = round.picture.script.cues.filter(isLanding);
      expect(landings.length).toBeGreaterThan(0);
      expect(landings.length).toBeLessThan(9);
      expect(Math.min(...landings.map(({ t }) => t))).toBeGreaterThan(hitAt);
    }
    expect(open).toBeGreaterThan(5);
  });

  it("sounds of the throw, the ball coming in and the net, and never of a mitt", () => {
    const heard = (round: BattingRound) =>
      round.picture.script.cues.flatMap((cue) => (cue.kind === "sound" ? [cue] : []));
    const { round } = newRound();
    for (let i = 0; i < 12; i++, round.next()) {
      const { release, plate, stop } = round.picture;
      const cues = heard(round);
      const hiss = cues.find(({ sound }) => sound === "pitch_hiss")!;
      expect(hiss.t).toBeCloseTo(release, 2);
      expect(hiss.t + hiss.seconds!).toBeCloseTo(plate, 2);
      expect(cues.map(({ sound }) => sound)).toContain("pitch_effort");
      expect(cues.filter(({ sound }) => /^glove/.test(sound))).toEqual([]);
      expect(stop?.by).toBe("cage");
      // The last one may still be on its way there when this one begins.
      const nets = cues.filter(({ sound, t }) => sound === "net" && t > round.takes);
      expect(nets.map(({ t }) => t)).toEqual([stop!.t]);
      // One that is swung at and missed gets there too.
      swingAt(round, -0.4);
      if (round.hitAt !== null) continue;
      const missed = heard(round).flatMap(({ sound, t }) => (t > round.takes ? [sound] : []));
      expect(missed.filter((sound) => sound === "net")).toHaveLength(1);
      expect(missed).not.toContain("glove_pop");
    }
  });

  it.each([-0.2, 0, 0.05, 0.1])("cracks once when the bat gets there, %s s from on time", (off) => {
    const { round } = newRound(forgivingAt(0));
    let hits = 0;
    for (let i = 0; i < 40 && hits < 6; i++, round.next()) {
      const { release, plate } = round.picture;
      run(round, () => round.time >= plate - 0.004 + off / 3.5 && round.time >= release);
      const mayFlick = i % 2 === 0;
      round.swing({ since: 0, mayFlick, isTouch: mayFlick });
      const cracks: { sound: string; at: number }[] = [];
      const hear = (seconds: number) => {
        const from = round.time;
        round.advance(seconds);
        for (const cue of round.picture.script.cues)
          if (cue.kind === "sound" && cue.sound.startsWith("bat_"))
            if (cue.t > from && cue.t <= round.time) cracks.push({ sound: cue.sound, at: cue.t });
      };
      hear(FRAME);
      hear(FRAME);
      // The finger says where to a moment after it touched.
      if (mayFlick) round.steer(LOFT.lift);
      const until = round.time + 0.6;
      while (round.time < until) hear(FRAME);
      // The swish is heard at the tap, and must not come a second time.
      expect(cracks).toHaveLength(round.hitAt === null ? 0 : 1);
      if (round.hitAt === null) continue;
      hits++;
      expect(Math.abs(cracks[0]!.at - round.hitAt)).toBeLessThan(0.06);
      // That is also when the ball in the picture leaves the bat, wherever the engine put it.
      const { ball } = round.picture.script;
      const leaves = ball.findLast(({ t0 }) => t0 <= round.hitAt! + 0.002)!;
      expect(Math.abs(leaves.t0 - round.hitAt)).toBeLessThan(0.002);
    }
    expect(hits).toBe(6);
  });

  it("keeps what came of a hit a secret until it can be seen, or a tap asks for the next", () => {
    const shown: number[] = [];
    const settled: number[] = [];
    let round: BattingRound | null = null;
    round = new BattingRound({
      game: () => game,
      choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
      slower: () => 3.5,
      forgiving: () => forgivingAt(0),
      onSettled: () => settled.push(round!.time),
      onShown: () => shown.push(round!.time),
    });
    const hit = () => {
      do {
        if (settled.length) round!.next();
        swingAt(round!);
        settled.length = shown.length = 0;
        run(round!, () => settled.length > 0);
      } while (round!.hitAt === null || round!.picture.stop);
    };
    hit();
    expect(shown).toHaveLength(0);
    const early = round.picture.script.cues.filter(({ kind }) => kind === "crowd");
    run(round, () => shown.length > 0);
    expect(shown[0]).toBeGreaterThan(settled[0]! + 0.3);
    for (const { t } of early) expect(t).toBeGreaterThanOrEqual(shown[0]! - 0.1);
    round.next();
    hit();
    run(round, () => round!.skip());
    expect(shown).toHaveLength(1);
    expect(round.isOver).toBe(false);
    expect(run(round, () => round!.isOver)).toBeLessThan(1);
  });

  it("shows the pitch slower and the rest at its own speed", () => {
    const { round } = newRound();
    const { release, plate } = round.picture;
    expect(run(round, () => round.time >= release)).toBeCloseTo(2, 0);
    expect(run(round, () => round.time >= plate)).toBeCloseTo((plate - release) * 3.5, 1);
  });

  it("changes nothing in the picture of what happened before the tap", () => {
    const { round } = newRound();
    const before = round.picture;
    swingAt(round);
    const { script } = round.picture;
    const now = round.time;
    for (const t of [now - 0.3, now - 0.1, now - 0.01]) {
      const [was, is] = [sampleBall(before.script, t)!, sampleBall(script, t)!];
      is.forEach((v, i) => expect(v).toBeCloseTo(was[i]!, 1));
    }
    const hands = (s: typeof script) => {
      const batter = s.actors.find(({ role }) => role === "batter")!;
      return sampleActor(batter, now - 0.005).pose.handR;
    };
    const [was, is] = [hands(before.script), hands(script)];
    expect(Math.hypot(...is.map((v, i) => v - was[i]!))).toBeLessThan(0.12);
  });

  it("says how early or late a swing was, and shows a ball let go as just that", () => {
    const { round, outcomes } = newRound();
    swingAt(round, 0.14);
    run(round, () => outcomes.length > 0);
    expect(Math.abs(outcomes[0]!.off! - 0.04)).toBeLessThan(0.012);
    run(round, () => round.isOver);
    round.next();
    run(round, () => outcomes.length > 1);
    expect(outcomes[1]).toMatchObject({ off: null, touched: false });
    run(round, () => round.isOver);
  });

  it("lets somebody whose taps are off by 80 ms touch the ball half the time at first", () => {
    const { round, outcomes } = newRound(forgivingAt(0));
    const N = 30;
    for (let i = 0; i < N; i++) {
      // Evenly spread shares of a bell curve, so that no chance is needed.
      const p = (i + 0.5) / N;
      const t = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p)));
      const z = t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t);
      swingAt(round, Math.sign(p - 0.5) * z * 0.08);
      run(round, () => round.isOver);
      round.next();
    }
    const touched = outcomes.filter((outcome) => outcome.touched).length;
    expect(touched / N).toBeGreaterThanOrEqual(0.5);
  }, 60_000);

  it("turns taps that are on time into hard hits, mostly in the air", () => {
    const { round, outcomes } = newRound(forgivingAt(0));
    const N = 20;
    for (let i = 0; i < N; i++) {
      swingAt(round);
      run(round, () => round.isOver);
      round.next();
    }
    const launches = outcomes.flatMap(({ event }) => event.recorded?.launch ?? []);
    const inPlay = outcomes.filter(({ event }) => event.outcome === "in_play").length;
    expect(inPlay / N).toBeGreaterThan(0.7);
    const lined = launches.filter(({ angle, speed }) => angle > 8 && angle < 45 && speed > 38);
    expect(lined.length / N).toBeGreaterThan(0.5);
    expect(outcomes.filter(({ event }) => event.result === "homerun").length).toBeGreaterThan(1);
  }, 60_000);

  it("rings the foul pole for a home run, and lets the ball lie where it falls", async () => {
    const undo = hitTheFoulPole(await loadGamePhysics(), 42.76);
    try {
      const { round, outcomes } = newRound(forgivingAt(0));
      for (let i = 0; i < 15 && !round.picture.script.onPole; i++) {
        if (i) round.next();
        swingAt(round);
        run(round, () => round.isOver);
      }
      expect(outcomes.at(-1)!.event.result).toBe("homerun");
      const { script } = round.picture;
      const sounds = script.cues.flatMap((cue) => (cue.kind === "sound" ? [cue.sound] : []));
      expect(sounds).toEqual(expect.arrayContaining(["pole", "pole_bright"]));
      expect(sampleBall(script, script.onPole!.t + 9)![1]).toBeCloseTo(0.0368, 2);
    } finally {
      undo();
    }
  }, 60_000);

  it("sends balls higher for a swipe up and lower for one down, without missing more", () => {
    const PITCHES = 40;
    const pitches = Array.from({ length: PITCHES }, (_, i) =>
      game.pitch(i + 1, { kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
    );
    const launches = (shape?: { loft: number }, count = PITCHES) =>
      pitches.slice(0, count).map(({ flight: { spot, arrives }, answer }, i) => {
        // A thumb that is up to 12 thousandths of a second off, by the same for every shape.
        const at = arrives + ((((i + 1) * 7) % 13) - 6) / 1000 / 3;
        const aim = { x: spot.x, y: spot.y + 0.03 };
        return answer({ swing: true, at, aim, ...(shape && { shape }) }).recorded?.launch;
      });
    const swung = (loft: number) => {
      const all = launches({ loft });
      const angles = all.map((launch) => launch?.angle ?? 0).sort((a, b) => a - b);
      return { touched: all.filter(Boolean).length, median: angles[PITCHES / 2]! };
    };
    expect(launches(undefined, 4)).toEqual(launches({ loft: 0 }, 4));
    const [level, up, down] = [swung(0), swung(LOFT.lift), swung(LOFT.low)];
    expect(up.median - level.median).toBeGreaterThan(5);
    expect(level.median - down.median).toBeGreaterThan(9);
    for (const { touched } of [up, down])
      expect(touched).toBeGreaterThanOrEqual(level.touched - PITCHES * 0.05);
  });

  it.each([
    ["a hit", 0.99],
    ["a miss", 0.45],
  ] as const)("finishes high or low as asked, on %s, and goes back from there", (_, share) => {
    const [low, level, high] = [LOFT.low, 0, LOFT.lift].map((loft) => {
      const { round } = newRound(forgivingAt(0));
      const { release, plate } = round.picture;
      run(round, () => round.time >= release + (plate - release) * share);
      round.swing({ since: 0, loft });
      run(round, () => !round.isSwinging);
      expect(round.hitAt !== null).toBe(share > 0.9);
      const track = round.picture.script.actors.find(({ role }) => role === "batter")!;
      const handAt = (t: number) => {
        const { root, scale, pose } = sampleActor(track, t);
        return toWorld(root, scale, pose.handL);
      };
      let was = handAt(round.time);
      for (let t = round.time; t < round.time + 1.6; t += 1 / 120) {
        const is = handAt(t);
        expect(Math.hypot(...is.map((v, i) => v - was[i]!)), t.toFixed(2)).toBeLessThan(0.145);
        was = is;
      }
      const { t1 } = track.segments.findLast(({ motion }) => motion === "bat_swing")!;
      return handAt(t1 - 0.01)[1] / track.physique.height;
    });
    expect(high! - level!).toBeGreaterThan(0.15);
    expect(level! - low!).toBeGreaterThan(0.2);
  });

  it.each([
    ["a tap", 0, 0.07, null],
    ["a flick up", 0, 0.03, 5],
    ["a short flick down", 0, 0.05, -3],
    ["a finger that stays", 0, 1, null],
    ["an early tap", -0.04, 0.07, null],
    ["a late tap", 0.04, 0.07, null],
  ] as const)("brings the bat down to the ball without a jump, for %s", (_, off, lifts, loft) => {
    const { round } = newRound(forgivingAt(0));
    const frame = 1 / 120;
    run(round, () => round.time >= round.picture.plate - 0.02 + off);
    while (round.time < round.picture.plate + off) round.advance(frame);
    const seen = () => {
      const { script } = round.picture;
      const track = script.actors.find(({ role }) => role === "batter")!;
      const { root, scale, pose } = sampleActor(track, round.time);
      const { side } = track.segments.findLast(({ motion }) => motion.startsWith("bat_"))!.params;
      return {
        hand: toWorld(root, scale, pose.handR),
        bat: toWorld(root, scale, batSweetSpot(pose, side)!),
        ball: sampleBall(script, round.time)!,
      };
    };
    const apart = (a: Vec3, b: Vec3) => Math.hypot(...a.map((v, i) => v - b[i]!));
    let was = seen();
    round.swing({ since: 0, mayFlick: true, isTouch: true });
    let nearest = Infinity;
    for (let t = 0; t < 0.6; t += frame) {
      if (t < lifts && t + frame >= lifts) {
        round.steer(loft);
        round.letGo();
      }
      const { isSwinging } = round;
      round.advance(frame);
      const is = seen();
      // Over the first frame he hardly moves, and the hands are never quicker than in a real swing.
      expect(apart(is.hand, was.hand), t.toFixed(3)).toBeLessThan(t < frame ? 0.05 : 0.4);
      if (isSwinging && !round.isSwinging) expect(round.hitAt).not.toBeNull();
      if (round.hitAt !== null) nearest = Math.min(nearest, apart(is.bat, is.ball));
      was = is;
    }
    expect(nearest).toBeLessThan(0.35);
  });

  it("doesn't throw the pitcher back when somebody hits it late", () => {
    const { round } = newRound(forgivingAt(0));
    const frame = 1 / 60;
    run(round, () => round.time >= round.picture.plate + 0.06);
    const hands = () => {
      const track = round.picture.script.actors.find(({ role }) => role === "P")!;
      const { root, scale, pose } = sampleActor(track, round.time);
      return [pose.handR, pose.handL].map((hand) => toWorld(root, scale, hand));
    };
    round.swing({ since: 0, mayFlick: true, isTouch: true });
    let [was, clock] = [hands(), round.time];
    let wentBack = 0;
    for (let t = 0; t < 0.5; t += frame) {
      round.advance(frame);
      const is = hands();
      is.forEach((hand, i) => expect(Math.hypot(...hand.map((v, k) => v - was[i]![k]!))).toBeLessThan(0.13)); // prettier-ignore
      wentBack = Math.max(wentBack, clock - round.time);
      [was, clock] = [is, round.time];
    }
    expect(wentBack).toBeGreaterThan(0.01);
  });

  it("keeps the hitter in the box with the bat, whatever comes of it", () => {
    const { round } = newRound();
    for (let i = 0; i < 6; i++) {
      swingAt(round);
      run(round, () => !round.isSwinging);
      const batter = round.picture.script.actors.find(({ role }) => role === "batter")!;
      const [now, later] = [round.time, round.time + 8].map((t) => sampleRoot(batter, t).at);
      expect(Math.hypot(later![0] - now![0], later![1] - now![1])).toBeLessThan(0.6);
      for (let t = round.time; t < round.time + 20; t += 0.25)
        expect(sampleActor(batter, t).hasBat).toBe(true);
      run(round, () => round.isOver);
      round.next();
    }
  });

  it("shows what came of every ball that was touched, fouls too, with time to read it", () => {
    const shown: [number, Outcome][] = [];
    let round: BattingRound | null = null;
    round = new BattingRound({
      game: () => game,
      choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
      slower: () => 3.5,
      forgiving: () => ({ timing: 1, read: 1 }),
      onSettled: () => {},
      onShown: (outcome) => shown.push([round!.time, outcome]),
    });
    let fouls = 0;
    for (let i = 0; i < 18; i++) {
      swingAt(round, ((i % 9) - 4) * 0.02);
      run(round, () => round!.isOver);
      const hit = round.hitAt;
      expect(shown).toHaveLength(hit === null ? 0 : 1);
      if (hit !== null) {
        const { script, event } = {
          ...round.picture,
          event: round.picture.script.event as PitchEvent,
        };
        expect(round.time - shown[0]![0]).toBeGreaterThan(0.75);
        if (event.outcome === "foul") {
          fouls += 1;
          // Nobody is there to pick it up.
          expect(script.ball.some(({ kind, t0 }) => kind === "held" && t0 > hit)).toBe(false);
        }
        for (let t = hit + 0.02; t < round.time; t += FRAME) {
          const [was, is] = [sampleBall(script, t - FRAME)!, sampleBall(script, t)!];
          expect(Math.hypot(...is.map((v, j) => v - was[j]!))).toBeLessThan(1.6);
        }
      }
      shown.length = 0;
      round.next();
    }
    expect(fouls).toBeGreaterThan(2);
  }, 60_000);
});

describe("other pitches or another speed", () => {
  const two = () => {
    const asked = { kind: game.kinds[0]!, slower: 3.5 };
    const round = new BattingRound({
      game: () => game,
      choose: () => ({ kind: asked.kind, target: { x: 0, y: 0 } }),
      slower: () => asked.slower,
      onSettled: () => {},
    });
    const comesNext = () => {
      const { number } = round;
      run(round, () => round.isOver);
      round.next();
      expect(round.number).toBe(number + 1);
    };
    /** Every joint of the pitcher and of the batter, and the balls. */
    const shown = () => {
      const { script } = round.picture;
      const joints = script.actors.flatMap((track) => {
        const { root, scale, pose } = sampleActor(track, round.time);
        return Object.values(jointsOf(pose)).map((at) => toWorld(root, scale, at));
      });
      const balls = [script.ball, ...script.spareBalls].map((ball) =>
        sampleBall({ ...script, ball }, round.time),
      );
      return [...joints, ...balls.filter((at) => at !== null)];
    };
    return { round, asked, comesNext, shown };
  };
  const thrownBy = (round: BattingRound) => round["watched"].recorded!.flight.kind;

  it.each([0, 0.3, 1, 1.6])(
    "are for the pitch that he is getting ready for, and nobody jumps, %s s into it",
    (seconds) => {
      const { round, asked, comesNext, shown } = two();
      comesNext();
      run(round, () => round.time >= round.takes - 1.6 + seconds);
      expect(round.time).toBeLessThan(round.windsUpAt);
      const { time } = round;
      const [before, ahead] = [shown(), round.windsUpAt - round.time];
      asked.kind = game.kinds.find((kind) => kind !== asked.kind)!;
      expect(round.chooseAgain()).toBe(true);
      const after = shown();
      expect(after).toHaveLength(before.length);
      const jumps = after.map((at, i) => Math.hypot(...at.map((x, k) => x - before[i]![k]!)));
      expect(Math.max(...jumps)).toBeLessThan(0.02);
      expect(round.time).toBeCloseTo(time, 1);
      expect(round.windsUpAt - round.time).toBeCloseTo(ahead, 1);
      expect(thrownBy(round)).toBe(asked.kind);
    },
  );
});
