import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame, playUntil } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { isSlide } from "../timeline/baserunning";
import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { ending, isShown, label } from "./games.testHelper";

/**
 * What the picture does with a ball in play. The numbers come from docs/broadcast/directing.md.
 */
vi.setConfig({ testTimeout: 60_000 });

const SCREENS = [
  ["upright", 0.46],
  ["wide", 1.78],
] as const;

const plays: PlayScript[] = [];
// A few plays at a time, because the limit on a step also has to hold on slow machines.
for (const seed of [3, 11, 42, 13]) {
  const inPlay = playGame(seed).events.filter(
    (event) => event.kind === "pitch" && event.outcome === "in_play",
  );
  const PARTS = 5;
  for (let part = 0; part < PARTS; part++)
    beforeAll(() => {
      for (const event of inPlay.filter((_, i) => i % PARTS === part))
        plays.push(buildPlayScript(event, { stage: null, pacing: "realistic" }));
    });
}

describe("balls in play", () => {
  it("follows balls that stay up alike, whether they are caught, drop in or leave the park", () => {
    const seen = new Map<string, Set<string>>();
    const looks = new Set<string>();
    for (const script of plays) {
      const { event, shots, ball, hit, revealAt } = script;
      if (event.kind !== "pitch" || !event.result || !hit?.fielder?.endsWith("F")) continue;
      const contact = contactOf(script);
      const flight = ball.find(({ kind, t0 }) => kind === "flight" && t0 >= contact - 0.01)!;
      const down = Math.min(flight.t1, revealAt) - contact;
      if (down < 3.75) continue;
      const cut = shots
        .filter(({ t }) => t > contact && t < contact + down - 0.05)
        .map(({ t, kind, subject }) => {
          const who = subject === hit.fielder ? "fielder" : subject;
          return `${(t - contact).toFixed(1)} ${kind} ${who}`;
        });
      const key = cut.join(", ");
      // On the way there, a look at a runner who waits on the bag. Only bases and outs decide that.
      if (cut.some((shot) => shot.includes(" runner "))) {
        const [, second, third] = event.before.baseLayout;
        expect(event.before.outs < 2 && Boolean(second || third), `#${event.seq}`).toBe(true);
        looks.add(key.replace(/runner_\d/, "runner"));
        continue;
      }
      seen.set(key, (seen.get(key) ?? new Set()).add(event.result));
    }
    expect([...seen.keys()]).toHaveLength(1);
    expect([...seen.values()][0].size).toBeGreaterThan(1);
    expect(looks.size).toBeLessThan(2);
  });

  /** coverage.test.ts has the seventh-inning stretch, with the most pictures of the crowd. */
  it("never shows the crowd twice in a row", () => {
    const twice = plays.filter(({ shots }) =>
      shots.some(({ kind }, i) => kind === "crowd" && shots[i + 1]?.kind === "crowd"),
    );
    expect(twice.map(({ event }) => event.seq)).toEqual([]);
  });
});

describe("plays at a base, over several games", () => {
  it.each(SCREENS)("has bag and umpire in a base seen from across the field (%s)", (_, aspect) => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const outside: string[] = [];
    let seen = 0;
    for (const script of plays) {
      script.shots.forEach(({ t, kind, size, subject }, i) => {
        if (kind !== "infield_high" || size !== "full") return;
        const until = script.shots[i + 1]?.t ?? script.duration;
        const call = script.cues.findLast((c) => c.kind === "umpire" && c.t >= t && c.t < until);
        if (!call) return;
        seen++;
        const rig = new CameraRig(camera);
        for (let time = t; time < call.t + 0.3; time += 1 / 30)
          rig.update({ script, time, replaying: false }, "auto", 1 / 30);
        camera.updateMatrixWorld();
        const across = script.actors
          .filter(({ role }) => role === subject || role.startsWith("ump_"))
          .map((actor) => {
            const { root, scale } = sampleActor(actor, call.t + 0.3);
            const chest = new Vector3(...toWorld(root, scale, [0, 1.3, 0])).project(camera);
            return { who: actor.role, x: Math.abs(chest.x) };
          });
        const cover = across.find(({ who }) => who === subject)!.x;
        const umpire = Math.min(
          ...across.flatMap(({ who, x }) => (who.startsWith("ump_") ? [x] : [])),
        );
        if (Math.max(cover, umpire) > 0.85)
          outside.push(`#${script.event.seq}: ${cover} ${umpire}`);
      });
    }
    expect(seen).toBeGreaterThan(5);
    expect(outside).toEqual([]);
  });

  it.each(SCREENS)("shows the last slide of a play on a batted ball (%s)", (screen, aspect) => {
    // Upright screens are too narrow for the takeoff as well as the bag.
    const skipped = screen === "upright" ? 0.2 : 0;
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const missed: string[] = [];
    let slides = 0;
    for (const script of plays) {
      const last = script.actors
        .filter(({ role }) => role === "batter" || role.startsWith("runner_"))
        .flatMap((actor) =>
          actor.segments.filter((s) => isSlide(s.motion)).map(({ t0 }) => ({ actor, t0 })),
        )
        .sort((a, b) => b.t0 - a.t0)[0];
      const { event } = script;
      // On a double play the picture is on the ball, which goes to the same bag.
      if (!last || event.kind !== "pitch" || event.result === "double_play") continue;
      slides++;
      const rig = new CameraRig(camera);
      for (let time = last.t0 - 1; time < last.t0 + 1; time += 1 / 30) {
        rig.update({ script, time, replaying: false }, "auto", 1 / 30);
        if (time < last.t0 + skipped) continue;
        camera.updateMatrixWorld();
        const { root, scale, pose } = sampleActor(last.actor, time);
        const { x, y } = new Vector3(...toWorld(root, scale, pose.pelvis)).project(camera);
        if (Math.max(Math.abs(x), Math.abs(y)) < 0.9) continue;
        missed.push(`#${event.seq} ${last.actor.role} at ${time.toFixed(1)}`);
        break;
      }
    }
    expect(slides).toBeGreaterThan(0);
    expect(missed).toEqual([]);
  });

  it.each(SCREENS)("never turns round to a base in a single frame (%s)", (_, aspect) => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const jumps: string[] = [];
    let cuts = 0;
    for (const script of plays) {
      const contact = contactOf(script);
      for (const { t, kind, size } of script.shots) {
        if (t < contact || size !== "full" || !kind.startsWith("infield_")) continue;
        cuts++;
        const rig = new CameraRig(camera);
        for (let time = t - 1; time < t; time += 1 / 30)
          rig.update({ script, time, replaying: false }, "auto", 1 / 30);
        const [from, was] = [camera.position.clone(), camera.quaternion.clone()];
        rig.update({ script, time: t + 0.001, replaying: false }, "auto", 1 / 30);
        const turned = camera.quaternion.angleTo(was);
        if (camera.position.distanceTo(from) < 5 && turned > 0.1)
          jumps.push(`#${script.event.seq} at ${t.toFixed(1)}: ${turned.toFixed(2)}`);
      }
    }
    expect(cuts).toBeGreaterThan(0);
    expect(jumps).toEqual([]);
  });
});

it("goes to the big screen on some home runs, only the home side's and while it celebrates", () => {
  const ours = (event: PlayEvent) => ending("homerun")(event) && event.battingTeam === 1;
  const homers = playUntil(3, { wanted: ours, count: 8 })
    .flat()
    .filter(ending("homerun"))
    .flatMap((event) =>
      (["realistic", "fast"] as const).map((pacing) =>
        buildPlayScript(event, { stage: null, pacing }),
      ),
    );
  const onScreen = homers.filter(({ shots, revealAt }) =>
    shots.some(({ kind, t }) => kind === "scoreboard" && t > revealAt),
  );
  expect(onScreen.length).toBeGreaterThan(0);
  expect(onScreen.length).toBeLessThan(homers.length);
  for (const { event, shots, revealAt, duration } of onScreen) {
    expect(event.battingTeam).toBe(1);
    const i = shots.findIndex(({ kind, t }) => kind === "scoreboard" && t > revealAt);
    // The message is up for ten seconds, and the hitter is what we come back to.
    expect(shots[i + 1].t - revealAt).toBeLessThan(10);
    expect(shots[i + 1].subject).toBe("batter");
    expect(duration - shots[i + 1].t).toBeGreaterThan(1);
  }
});

describe("hits inside the park", () => {
  /** Seconds a picture of a hit may go without anybody in it. The reported triple went 4.3. */
  const DESERTED = 1.4;
  const HEIGHTS = [0.9, 1.6];

  /** Reported: only grass, wall and seats while a long hit is in the air. */
  it.each([
    ["upright", 0.46],
    ["wide", 1.78],
  ])("somebody is in the picture on every hit inside the park, %s", async (_, aspect) => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const problems: string[] = [];
    let hits = 0;
    for (const script of plays.slice(0, 50)) {
      const { event } = script;
      if (event.kind !== "pitch" || event.outcome !== "in_play" || event.result === "homerun")
        continue;
      hits++;
      await takeTurn();
      const rig = new CameraRig(camera);
      const contact = script.cues.find((c) => c.kind === "sound" && c.sound.startsWith("bat_"))!.t;
      let since = contact;
      for (let time = contact; time < script.revealAt; time += 0.1) {
        rig.update({ script, time, replaying: false }, "auto", 0.1);
        camera.updateMatrixWorld();
        const seen = script.actors.some((actor) => {
          if (!isShown(actor, time)) return false;
          const [x, z] = sampleRoot(actor, time).at;
          return HEIGHTS.some((y) => {
            const at = new Vector3(x, y, z).project(camera);
            return Math.max(Math.abs(at.x), Math.abs(at.y)) < 1 && at.z < 1;
          });
        });
        if (seen) since = time;
        else if (time - since > DESERTED) {
          problems.push(label(script, event.result ?? "", time));
          break;
        }
      }
    }
    expect(hits).toBeGreaterThan(20);
    expect(problems).toEqual([]);
  });
});
