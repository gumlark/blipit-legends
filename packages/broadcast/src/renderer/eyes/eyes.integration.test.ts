import { liveFrom } from "@blipit/scene3d/renderer/eyes/attention";
import { EyesView } from "@blipit/scene3d/renderer/eyes/EyesView";
import { headOf } from "@blipit/scene3d/renderer/eyes/head";
import { personAt } from "@blipit/scene3d/renderer/eyes/person";
import type { EyesChoice, EyesRole } from "@blipit/scene3d/renderer/eyes/roles";
import { thrownPitch } from "@blipit/scene3d/renderer/zone/thrownPitch";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleBall, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { degreesBetween, film, jointsOf, segmentAt } from "../../regressions/games.testHelper";
import {
  handChange,
  handPitch,
  handPlays,
  handState,
  handSteal,
} from "../../testing/handPlays.testHelper";
import type { PlayScript } from "../../timeline/playScript";

const role = (name: EyesRole): EyesChoice => ({ kind: "role", role: name });
const STEP = 1 / 30;
/** Sine of the angle from which a ball is as good as overhead: 65 degrees. */
const OVERHEAD = 0.906;
const ended = (result: string) => (s: PlayScript) =>
  s.event.kind === "pitch" && s.event.result === result;

/** An inning in which most things happen once. What needs no real camera is in `eyes.test.ts`. */
const game = film(
  handPlays(
    handState(),
    { result: "single" },
    (now) => handSteal(now),
    { result: "ground_out" },
    { result: "fly_out" },
    { result: "homerun" },
    { result: "walk" },
    { result: "strikeout" },
    { result: "homerun" },
  ),
);
/** An inning of outs, after which the infield throws the ball round. */
const outs = film(
  handPlays(
    handState(),
    { result: "strikeout" },
    { result: "ground_out" },
    { result: "fly_out" },
    { result: "ground_out" },
    { result: "strikeout" },
    { result: "fly_out" },
  ),
);

const headAt = (track: ActorTrack, time: number): Vector3 => {
  const { root, scale, pose } = sampleActor(track, time);
  return new Vector3(...toWorld(root, scale, jointsOf(pose).head));
};

describe("the view", () => {
  let camera: PerspectiveCamera;
  let canvas: HTMLCanvasElement;
  let view: EyesView;
  beforeEach(() => {
    camera = new PerspectiveCamera(30, 16 / 9, 0.3, 900);
    canvas = document.createElement("canvas");
    view = new EyesView(camera, canvas);
  });
  afterEach(() => view.dispose());

  /** Shows a play the way the scene does, and calls back after every picture. */
  const watch = (
    script: PlayScript,
    each: (time: number) => void = () => {},
    from = 0,
    step = STEP,
  ) => {
    for (let time = from; time <= script.duration; time += step) {
      view.setActive(true);
      view.update({ script, time }, step);
      camera.updateMatrixWorld();
      each(time);
    }
  };

  it("rides along with the head, without a jolt or a whirl", () => {
    const plays = game.slice(0, 3);
    const worst = { turn: 0, bob: 0, jump: 0, off: 0, sunk: 0 };
    const where: Record<string, string> = {};
    const note = (key: keyof typeof worst, value: number, what: string) => {
      if (value > worst[key]) [worst[key], where[key]] = [value, what];
    };
    for (const name of ["batter", "C", "SS", "CF", "ump_plate", "ump_first"] as const) {
      view.choose(role(name));
      for (const script of plays) {
        let before: { at: Vector3; to: Vector3 } | null = null;
        const look = (time: number) => {
          const to = camera.getWorldDirection(new Vector3());
          const at = camera.position.clone();
          const what = `#${script.event.seq} ${name} ${time.toFixed(1)}`;
          const real = view.own && headAt(view.own.track, time);
          if (real) {
            if (!view.own!.unseen) note("sunk", real.y - at.y, what);
            note("off", at.distanceTo(real), what);
          }
          if (before) {
            note("jump", at.distanceTo(before.at), what);
            note("turn", to.angleTo(before.to) / STEP, what);
            note("bob", Math.abs(at.y - before.at.y) / STEP, what);
          }
          before = { at, to };
        };
        // One play from the start, and the others once they get going.
        watch(script, look, script === plays[0] ? 0 : liveFrom(script) - 6);
      }
    }
    // Radians and metres a second. A real head turns faster; a picture may not.
    expect(worst.turn, where.turn).toBeLessThan(4.6);
    expect(worst.bob, where.bob).toBeLessThan(1.8);
    expect(worst.off, where.off).toBeLessThan(0.9);
    // Nobody covers more ground than this in one picture, so nothing may jump either.
    expect(worst.jump, where.jump).toBeLessThan(0.36);
    // Any lower and the view would be inside their own chest.
    expect(worst.sunk, where.sunk).toBeLessThan(0.12);
  }, 120_000);

  it("keeps a batted ball in a fielder's picture", () => {
    const spot = new Vector3();
    for (const name of ["SS", "CF", "P", "ump_plate"] as const) {
      view.choose(role(name));
      let [seen, all] = [0, 0];
      for (const script of outs.filter(ended("fly_out"))) {
        const look = (time: number) => {
          const ball = sampleBall(script, time);
          if (!ball || time < liveFrom(script) + 0.6 || time > script.revealAt) return;
          const metres = camera.position.distanceTo(spot.set(...ball));
          // Nobody bends their head far enough back for a ball right above them.
          if (metres < 3 || (ball[1] - camera.position.y) / metres > OVERHEAD) return;
          spot.project(camera);
          all++;
          if (Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1 && spot.z < 1) seen++;
        };
        watch({ ...script, duration: script.revealAt }, look, contactOf(script) - 1);
      }
      expect(all).toBeGreaterThan(100);
      expect(seen / all, name).toBeGreaterThan(0.88);
    }
  }, 60_000);

  it("does not move or turn before the bat meets the ball, whatever happens next", () => {
    const results = ["homerun", "fly_out", "ground_out", "single", "strikeout", "walk"];
    const plays = results.map((result) => game.find(ended(result))).filter((s) => s !== undefined);
    expect(plays.length).toBeGreaterThan(4);
    for (const name of ["batter", "C", "SS", "CF", "ump_plate", "runner"] as const) {
      for (const script of plays) {
        // Afresh, so that nobody is still turning round from the last play.
        view.choose(role(name));
        // The pitch that is hit or missed, not one of the warm-up throws of a new pitcher.
        const crossed = Math.min(contactOf(script), thrownPitch(script)?.cross ?? Infinity);
        const looks: { to: Vector3; fov: number }[] = [];
        const until = Math.min(crossed, liveFrom(script)) - STEP;
        const look = () =>
          looks.push({ to: camera.getWorldDirection(new Vector3()), fov: camera.fov });
        watch({ ...script, duration: until }, look, Math.max(0, crossed - 0.6));
        expect(looks.length).toBeGreaterThan(10);
        for (const { to, fov } of looks) {
          expect(to.angleTo(looks[0]!.to), `${name}, #${script.event.seq}`).toBeLessThan(0.2);
          expect(fov).toBeCloseTo(looks[0]!.fov, 0);
        }
      }
    }
  }, 60_000);

  it("holds still with motion turned off, and only ever cuts", () => {
    view.setStill(true);
    const plays = film(
      handPlays(
        handState(),
        { result: "single" },
        (now) => handSteal(now),
        (now) => handChange(now, "pitching_change"),
        (now) => handChange(now, "pinch_hitter"),
      ),
    );
    for (const name of ["batter", "runner", "P", "C"] as const)
      for (const script of plays) {
        view.choose(role(name));
        const what = `${name}, ${script.event.kind} #${script.event.seq}`;
        const spots = new Set<string>();
        let seen = false;
        const look = () => {
          // To the millimetre: nobody sees less.
          const to = camera.getWorldDirection(new Vector3());
          const picture = [...camera.position.toArray(), ...to.toArray(), camera.fov];
          spots.add(String(picture.map((v) => v.toFixed(3))));
          seen ||= view.own?.unseen === false;
        };
        watch(script, look, 0, 1 / 10);
        expect(seen, what).toBe(false);
        // On arrival, after walking off, and perhaps for somebody new.
        expect(spots.size, what).toBeLessThan(6);
      }
  });

  /** Degrees between the middle of the picture and a spot on the ground plan. */
  const offBy = (spot: readonly number[]): number => {
    const to = camera.getWorldDirection(new Vector3());
    const { x, z } = camera.position;
    return Math.abs(
      degreesBetween(Math.atan2(to.x, to.z), Math.atan2(spot[0]! - x, spot.at(-1)! - z)),
    );
  };

  it("goes from a home run in the stands to the hitter on the way round", () => {
    const off: number[] = [];
    for (const script of game.filter(ended("homerun")).slice(0, 1)) {
      const hitter = script.actors.find((actor) => actor.role === "batter")!;
      const landed = script.ball.find(({ kind }) => kind === "dead")!.t0;
      for (const name of ["LF", "RF", "C", "ump_first"] as const) {
        view.choose(role(name));
        let inReach = 0;
        const look = (time: number) => {
          const { at, speed } = sampleRoot(hitter, time);
          const { facing } = headOf(view.own!.track, time);
          const { x, z } = camera.position;
          const turned = degreesBetween(Math.atan2(at[0] - x, at[1] - z), facing);
          // Nobody turns the head right round after him, and coming round takes a moment.
          const reaches = time > landed + 1.5 && speed > 3 && Math.abs(turned) < 80;
          inReach = reaches ? inReach + STEP : 0;
          if (inReach > 1.5) off.push(offBy(at));
        };
        watch(script, look, landed - 2);
      }
    }
    expect(off.length).toBeGreaterThan(500);
    expect(off.filter((angle) => angle < 15).length / off.length).toBeGreaterThan(0.95);
  });

  it("shows a batter who is out the way to the dugout, not the ball behind him", () => {
    let [ahead, all] = [0, 0];
    for (const script of outs) {
      view.choose(role("batter"));
      let walking = 0;
      const look = (time: number) => {
        const track = view.own?.track;
        const now = track && segmentAt(track, time);
        const ball = script.ball.findLast(({ t0 }) => t0 <= time);
        if (now?.motion !== "walk" || ball?.kind !== "held") return void (walking = 0);
        walking += STEP;
        const [dx, dz] = headOf(track!, time).moving;
        // Time to hear that it is over, and to turn round.
        if (walking < 3 || Math.hypot(dx, dz) < 1) return;
        const { x, z } = camera.position;
        all++;
        if (offBy([x + dx, 0, z + dz]) < 40) ahead++;
      };
      watch(script, look, script.revealAt);
    }
    expect(all).toBeGreaterThan(50);
    expect(ahead / all).toBeGreaterThan(0.9);
  });

  it("sees a throw round the infield come to its own glove", () => {
    let throws = 0;
    for (const script of outs) {
      const contact = contactOf(script);
      script.ball.forEach((part, i) => {
        const [from, to] = [script.ball[i - 1], script.ball[i + 1]];
        if (part.kind !== "flight" || from?.kind !== "held" || to?.kind !== "held") return;
        if (!/^([123]B|SS)$/.test(to.by) || part.t1 > contact || part.t1 - part.t0 < 0.6) return;
        throws++;
        view.choose(role(to.by as EyesRole));
        let off = 180;
        const from0 = Math.max(0, part.t0 - 0.5);
        watch(
          { ...script, duration: part.t1 - 0.1 },
          (time) => (off = offBy(sampleBall(script, time)!)),
          from0,
        );
        expect(off, `#${script.event.seq} to ${to.by}`).toBeLessThan(25);
      });
    }
    expect(throws).toBeGreaterThan(3);
  });

  it("turns back to the field once a batter has gone into the dugout", () => {
    // Everybody stays to celebrate the last out, so there is time for him to get there.
    const before = handState({ inning: 9, atBat: 1, outs: 2, score: [3, 0] });
    const [script] = film([handPitch({ before, result: "strikeout" })]);
    expect(personAt(script!, script!.duration, role("batter"))).toBeNull();
    view.choose(role("batter"));
    watch({ ...script!, duration: script!.duration + 3 });
    expect(view.own).toBeNull();
    expect(offBy([0, 0, -9])).toBeLessThan(5);
  });
});
