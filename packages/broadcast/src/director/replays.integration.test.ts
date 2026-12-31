import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { blockedShare, castPlanned, castReplay } from "@blipit/scene3d/renderer/cameras/casting";
import { STATIONS } from "@blipit/scene3d/renderer/cameras/stations";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { Shot } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { battedBallOf } from "@feat/gameplay/context/playEvents";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";

import { playGame, playUntil } from "@test/helpers/broadcast";

import divesForOuts from "../../../../src/test/plays/saved/dives-for-outs.json";
import divesInVain from "../../../../src/test/plays/saved/dives-in-vain.json";
import { timedScript } from "../booth/testing/pictureTimes";
import { ending, filmWhere } from "../regressions/games.testHelper";
import { isSlide } from "../timeline/baserunning";
import { buildPlayScript } from "../timeline/buildScript";
import { filmSaved } from "../timeline/filmSaved.testHelper";
import type { PlayScript } from "../timeline/playScript";
import { significanceOf } from "../timeline/significance";
import { replaysFor } from "./replays";

const LIKE_TV = { pacing: "realistic", enabled: true, deciding: false } as const;

/** Whether somebody left their feet for the ball. */
const isTry = (event: PlayEvent): boolean => {
  const effort = event.kind === "pitch" && event.result && battedBallOf(event)?.effort;
  return effort === "dive" || effort === "leap";
};
/** Without a film: big enough to be seen again, a try, or a strikeout whose turn it is. */
const mayBeSeenAgain = (event: PlayEvent): boolean =>
  significanceOf(event) >= 0.4 ||
  isTry(event) ||
  replaysFor(timedScript(event, undefined, "realistic"), LIKE_TV) !== null;
/** Only a film tells whether an out on a batted ball was a great play. */
const isPutOut = (event: PlayEvent): boolean =>
  event.kind === "pitch" && event.outs > 0 && Boolean(event.contact);
/** Films of the plays in a game that are shown again. */
const shownAgain = (events: PlayEvent[]): PlayScript[] =>
  filmWhere(events, (event) => mayBeSeenAgain(event) || isPutOut(event)).filter((script) =>
    replaysFor(script, LIKE_TV),
  );

let game: PlayEvent[];
const big: PlayScript[] = [];
/** The biggest of two more games, for what one game shows too seldom. */
const more: PlayScript[] = [];
// An inning a step, so that no step is long on a slow computer.
beforeAll(() => {
  game = playGame(42).events;
});
for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9])
  beforeAll(() => {
    big.push(...shownAgain(game.filter(({ inning }) => inning === n)));
  });
for (const seed of [11, 3])
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9])
    beforeAll(() => {
      const events = playGame(seed).events.filter(({ inning }) => inning === n);
      const scripts = filmWhere(events, mayBeSeenAgain);
      more.push(...scripts.filter((script) => replaysFor(script, LIKE_TV)));
    });

describe("Plays shown again by themselves", () => {
  it("are the big ones: some every inning, never most of the game", () => {
    expect(big.length).toBeGreaterThan(24);
    expect(big.length).toBeLessThan(game.length / 5);
    for (const event of game) {
      if (event.kind !== "pitch" || event.result !== "homerun" || event.endsGame) continue;
      expect(big.map((script) => script.event)).toContain(event);
    }
  });

  it("take a few seconds, stay inside the play and never repeat the live picture", () => {
    for (const script of [...big, ...more]) {
      const clips = replaysFor(script, LIKE_TV)!;
      const seconds = clips.reduce((sum, { from, to, rate }) => sum + (to - from) / rate, 0);
      expect(seconds).toBeGreaterThan(2);
      expect(seconds).toBeLessThan(16);
      for (const { from, to, shot } of clips) {
        expect(from).toBeGreaterThanOrEqual(0);
        expect(to).toBeLessThanOrEqual(script.duration);
        expect(to).toBeGreaterThan(from);
        const name = `#${script.event.seq} ${shot!.kind}`;
        const again = castReplay(script, { t: from, ...shot! }, to)!;
        script.shots.forEach(({ t }, i) => {
          const live = castPlanned(script, i);
          if (!live || t >= to || (script.shots[i + 1]?.t ?? Infinity) <= from) return;
          const metres = Math.hypot(...STATIONS[live].map((v, k) => v - STATIONS[again][k]));
          expect(metres, `${name}: ${again} after ${live}`).toBeGreaterThan(8);
        });
      }
    }
  });

  it("show the slide of a runner who is out from its start", () => {
    const forced = ending("fielders_choice");
    const plays = playUntil(3, { wanted: forced, count: 6 })
      .flat()
      .filter(forced)
      .map((event) => buildPlayScript(event, { stage: null, pacing: "realistic" }));
    let slides = 0;
    for (const script of plays) {
      // However small the play, as if it had been big enough to see again.
      const [clip] = replaysFor({ ...script, significance: 1 }, LIKE_TV) ?? [];
      if (clip?.shot!.kind !== "runner") continue;
      const { segments } = script.actors.find(({ role }) => role === clip.shot!.subject)!;
      const slide = segments.findLast(({ motion }) => isSlide(motion));
      if (!slide) continue;
      slides++;
      expect(clip.from).toBeLessThan(slide.t0);
      expect(clip.to).toBeGreaterThan(slide.t0 + 1);
    }
    expect(slides).toBeGreaterThan(0);
  });

  it("and live pictures look down on a base from across the field, clear of the net", () => {
    let bases = 0;
    const above = ({ kind, subject }: Omit<Shot, "t">): boolean =>
      kind === "infield_high" && subject !== null && subject !== "ball";
    for (const script of [...big, ...more]) {
      const live = script.shots.flatMap((shot, i) =>
        above(shot) ? [{ who: shot.subject, t: shot.t + 1, station: castPlanned(script, i)! }] : [],
      );
      const again = (replaysFor(script, LIKE_TV) ?? []).flatMap(({ from, to, shot }) =>
        above(shot!)
          ? [{ who: shot!.subject, t: to, station: castReplay(script, { t: from, ...shot! }, to)! }]
          : [],
      );
      for (const { who, t, station } of [...live, ...again]) {
        const { at } = sampleRoot(script.actors.find(({ role }) => role === who)!, t);
        if (Math.abs(at[0]) < 10) continue;
        bases++;
        expect(Math.sign(STATIONS[station][0])).toBe(-Math.sign(at[0]));
      }
    }
    expect(bases).toBeGreaterThan(0);
  });

  it("are shown by the cameras they were planned for", () => {
    const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
    for (const script of big)
      for (const { from, to, shot } of replaysFor(script, LIKE_TV)!) {
        const rig = new CameraRig(camera);
        const view = { script, until: to, replaying: true, shot };
        rig.update({ ...view, time: from + 0.1, elapsed: 0.1 }, "auto", 0.1);
        const planned = STATIONS[castReplay(script, { t: from, ...shot! }, to)!];
        const metres = Math.hypot(...camera.position.toArray().map((v, i) => v - planned[i]));
        expect(metres, `#${script.event.seq} ${shot!.kind}`).toBeLessThan(0.1);
      }
  });

  it("are left out at Fast and Instant, on request, and while a manager has to decide", () => {
    for (const script of big) {
      for (const pacing of ["fast", "instant"] as const)
        expect(replaysFor(script, { ...LIKE_TV, pacing })).toBeNull();
      expect(replaysFor(script, { ...LIKE_TV, enabled: false })).toBeNull();
      expect(replaysFor(script, { ...LIKE_TV, deciding: true })).toBeNull();
    }
  });

  it("go to the base only when there was a slide", () => {
    const clips = (result: string, sliding: boolean) =>
      big
        .filter(({ event }) => event.kind === "pitch" && event.result === result)
        .filter(
          ({ actors }) =>
            sliding ===
            actors
              .find(({ role }) => role === "batter")!
              .segments.some(({ motion }) => motion.startsWith("slide")),
        )
        .map((script) => replaysFor(script, LIKE_TV)!.length);
    for (const result of ["double", "triple"]) {
      expect(clips(result, true).every((count) => count === 2)).toBe(true);
      expect(clips(result, false).every((count) => count === 1)).toBe(true);
    }
    expect(clips("double", false).length).toBeGreaterThan(0);
  });

  describe("of a dive or a leap", () => {
    const EFFORT = /^field_(dive|layout|(wall_)?leap)$/;
    /** Whoever left their feet for the ball and held on to it, and when they had it. */
    const heroOf = ({ actors, ball }: PlayScript) => {
      for (const { role, segments } of actors)
        for (const { motion, t0, t1 } of segments) {
          if (!EFFORT.test(motion)) continue;
          const got = ball.find((b) => b.kind === "held" && b.by === role && b.t0 >= t0);
          if (got && got.t0 <= t1) return { role, at: got.t0 };
        }
      return null;
    };
    const tries = ({ actors }: PlayScript) =>
      actors.some(({ segments }) => segments.some(({ motion }) => EFFORT.test(motion)));
    let robbed: { script: PlayScript; hero: NonNullable<ReturnType<typeof heroOf>> }[];
    beforeAll(() => {
      robbed = filmSaved(divesForOuts).map((script) => ({ script, hero: heroOf(script)! }));
    });

    it("start with the fielder, seen by the camera, as the ball gets there", () => {
      const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
      for (const { script, hero } of robbed) {
        const name = `#${script.event.seq} ${hero.role}`;
        const [{ from, to, shot }] = replaysFor(script, LIKE_TV)!;
        expect(shot!.subject, name).toBe(hero.role);
        expect(from, name).toBeLessThan(hero.at - 1);
        expect(to, name).toBeGreaterThan(hero.at + 1);
        const rig = new CameraRig(camera);
        const view = { script, until: to, replaying: true, shot };
        for (let time = from; time < hero.at; time += 0.05)
          rig.update({ ...view, time, elapsed: time - from }, "auto", 0.05);
        camera.updateMatrixWorld();
        const ball = new Vector3(...sampleBall(script, hero.at)!).project(camera);
        expect(Math.max(Math.abs(ball.x), Math.abs(ball.y)), name).toBeLessThan(0.8);
        // Nobody stands in front of him.
        const spots = script.actors
          .filter(({ visible }) => hero.at >= visible[0] && hero.at <= visible[1])
          .map((track) => ({ role: track.role, at: sampleRoot(track, hero.at).at }));
        const at = spots.find(({ role }) => role === hero.role)!.at;
        const others = spots.filter(({ role }) => role !== hero.role).map((one) => one.at);
        const station = castReplay(script, { t: from, ...shot! }, to)!;
        expect(blockedShare(station, [{ at, others }]), name).toBe(0);
      }
    });

    it("go on to the outs when stopping the ball was only half of it", () => {
      const stopped = robbed.filter(({ script: { event } }) => {
        return !(event.kind === "pitch" && event.outs === 1 && battedBallOf(event)?.caught);
      });
      expect(stopped.length).toBeGreaterThan(0);
      for (const { script } of stopped) {
        const clips = (significance: number) => replaysFor({ ...script, significance }, LIKE_TV);
        expect(clips(0.3), `#${script.event.seq}`).toHaveLength(1);
        expect(clips(1), `#${script.event.seq}`).toHaveLength(2);
      }
    });

    it("are left out when it got nobody out", () => {
      const inVain = filmSaved(divesInVain);
      expect(inVain.every(tries)).toBe(true);
      for (const script of inVain)
        for (const { shot } of replaysFor(script, LIKE_TV) ?? [])
          expect(["batter", "ball"]).toContain(shot!.subject);
    });
  });

  it("are the same every time a game is watched", () => {
    const again = shownAgain(game.filter(({ inning }) => inning < 4));
    expect(again.length).toBeGreaterThan(1);
    expect(again).toEqual(big.slice(0, again.length));
  });
});
