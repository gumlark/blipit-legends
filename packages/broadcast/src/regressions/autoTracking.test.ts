import { CameraRig, onAir } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { customTeamToHandednessMap } from "@feat/customTeams/adapters/customTeamAdapter";
import { demoTeamInput } from "@feat/customTeams/generation/demoRoster";
import { DEMO_TEAMS } from "@feat/customTeams/generation/demoTeams";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { umpiresForSeed } from "@feat/gameplay/umpires/assignUmpires";
import * as rng from "@shared/utils/rng";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it, vi } from "vitest";

import type { TeamWithRoster } from "@storage/types";
import { playGame } from "@test/helpers/broadcast";
import { startEngineGame } from "@test/helpers/engine";
import { customMatchup } from "@test/helpers/metricsTeams";
import { playThroughPitch } from "@test/helpers/recordedGame";

import { Director } from "../director/Director";
import type { PlayScript } from "../timeline/playScript";
import { TICKS } from "../timeline/recordedBall";

const stock = async () => {
  const club = (id: string) => {
    const def = DEMO_TEAMS.find((d) => d.demoId === id)!;
    return { ...demoTeamInput(def), id } as TeamWithRoster;
  };
  const away = club("ct_demo_lak"),
    home = club("ct_demo_riv");
  const { setup } = customMatchup(away, home);
  return startEngineGame(
    rng.reinitSeed("37"),
    {
      ...setup,
      handednessByTeam: [away, home].map(customTeamToHandednessMap),
      umpires: umpiresForSeed("37"),
      timeOfDay: "day",
    },
    await loadGameEngine(),
  );
};
// First two are the measured Low canvases inside 390×844 and 1280×800 pages.
const screens = [390 / 488, 1168 / 624, 390 / 844, 16 / 9];
const fps = 60;

function follow(
  script: PlayScript,
  from: number,
  through: number,
  director?: Director,
  loose?: { miss: number; pickup: number },
) {
  const contact = contactOf(script);
  expect(Number.isFinite(contact)).toBe(true);
  for (const aspect of screens) {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const rig = new CameraRig(camera);
    let frames = 0;
    let previous:
      | { shot: ReturnType<typeof onAir>["shot"]; facing: Vector3; fov: number }
      | undefined;
    // Follow the same lens history through every cut, starting at script or clip start.
    if (director) director.seekReplay(0);
    const clip = director?.replay();
    if (clip) {
      expect(clip.from).toBeLessThan(contact + from);
      expect(clip.to).toBeGreaterThanOrEqual(contact + through);
    }
    const start = clip?.from ?? 0;
    const step = (clip?.rate ?? 1) / fps;
    for (let frame = 0; start + frame * step <= contact + through; frame++) {
      const view = director ? director.frame()! : { script, time: frame / fps, replaying: false };
      const { time } = view;
      rig.update(view, "auto", 1 / fps);
      director?.advance(1 / fps);
      camera.updateMatrixWorld();
      if (time < contact + from) continue;
      frames++;
      const { shot } = onAir(script, time);
      const label = [script.event.seq, aspect, shot.kind, (time - contact).toFixed(3)].join(" / ");
      const ball = sampleBall(script, time);
      if (!ball) throw Error("Missing ball at " + label);
      const p = new Vector3(...ball).project(camera);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)), label).toBeLessThan(1);
      // Use the same pan and zoom limits as cameras.test.ts. A cut is a new shot.
      const facing = camera.getWorldDirection(new Vector3());
      if (previous?.shot === shot) {
        const sweep = (facing.angleTo(previous.facing) * 180) / Math.PI;
        expect((sweep * fps) / camera.fov, label).toBeLessThan(2.6);
        expect(Math.abs(Math.log2(camera.fov / previous.fov)) * fps, label).toBeLessThan(5.5);
      }
      previous = { shot, facing, fov: camera.fov };
      if (shot.kind === "infield_high" && shot.subject === "2B") {
        const umpire = script.actors.find((a) => a.role === "ump_second")!;
        const [x, z] = sampleRoot(umpire, time).at;
        const v = new Vector3(x, 0.8, z).project(camera);
        expect(
          Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)),
          label + " umpire",
        ).toBeLessThan(1);
      }
      const afterMiss = loose && time >= contact + loose.miss;
      if (shot.includeRunners || afterMiss) {
        for (const actor of script.actors) {
          const chasing = afterMiss && time <= contact + loose.pickup && actor.role === "1B";
          if (!chasing && actor.role !== "batter" && !actor.role.startsWith("runner_")) continue;
          if (time < actor.visible[0] || time > actor.visible[1]) continue;
          const [x, z] = sampleRoot(actor, time).at;
          for (const height of [0, 2]) {
            const v = new Vector3(x, height, z).project(camera);
            expect(
              Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)),
              label + " " + actor.role,
            ).toBeLessThan(1);
          }
        }
      }
    }
    expect(frames).toBeGreaterThan(0);
  }
}

it("frames the pickups, catches and pickoff in the stock exhibition from qa-621", async () => {
  const game = await stock();
  const play = (pitch: number, batter: number, result: string) => {
    const event = playThroughPitch(game, pitch).findLast((e) => e.kind === "pitch");
    if (!event || event.kind !== "pitch") throw Error("Missing pitch");
    expect(event.batterId.endsWith("_lineup" + batter)).toBe(true);
    expect(event.result).toBe(result);
    const director = new Director("realistic");
    director.enqueue([event]);
    return director.frame()!.script;
  };
  const single = play(7, 1, "single");
  follow(single, 0.32, 6.05);
  const first = play(10, 2, "ground_out");
  follow(first, 0.32, 3.92);
  const force = play(25, 2, "fielders_choice");
  follow(force, 0.32, 4.5);
  expect(onAir(force, contactOf(force) + 3.2).shot.includeRunners).toBe(true);
  expect(onAir(force, contactOf(force) + 3.7).shot.includeRunners).toBe(true);
  expect(onAir(force, contactOf(force) + 3.93).shot.subject).toBe("2B");
  playThroughPitch(game, 27);
  game.pitch();
  expect(game.events().at(-1)).toMatchObject({ kind: "pickoff", pickoff: { base: 1 } });
  const patel = play(39, 6, "double");
  expect(patel.event).toMatchObject({
    inning: 2,
    battingTeam: 0,
    before: { outs: 1 },
    after: { score: [1, 0] },
  });
  follow(patel, 0.32, 8.02);
  const hit = contactOf(patel);
  expect(onAir(patel, hit + 7.68).shot.includeRunners).toBe(true);
  expect(onAir(patel, hit + 8.4).shot).toMatchObject({ kind: "runner", subject: "batter" });
  const replay = new Director("realistic");
  replay.enqueue([patel.event]);
  for (let i = 0; i < 400 && !replay.snapshot().canReplay; i++) replay.advance(0.2);
  replay.startReplay();
  expect(replay.snapshot().clip?.kind).toBe("manual");
  const clip = replay.replay()!;
  const contact = contactOf(clip.script);
  const relay = onAir(clip.script, contact + 7.68);
  expect(relay.shot.includeRunners).toBe(true);
  expect(clip.script.hit?.fielder).toBe("CF");
  expect(relay.shot.t - contact).toBeCloseTo(6.5);
  expect(onAir(clip.script, relay.until).shot).toMatchObject({ kind: "runner", subject: "batter" });
  follow(clip.script, 6.5, relay.until - contact, replay);
  playThroughPitch(game, 43);
  game.pitch();
  expect(game.events().at(-1)).toMatchObject({
    kind: "pickoff",
    pickoff: { base: 2 },
    before: { balls: 2, strikes: 2 },
  });
}, 60000);

it("keeps the recovery and both advances in the picture after a throw gets past first", async () => {
  // The exhibition sets a weather seed. Recreate this game's neutral weather
  // during team setup only, leaving every pitch and fielding decision to the engine.
  const engine = await loadGameEngine();
  const weatherSeed = vi.spyOn(rng, "peekSeed").mockReturnValue(null);
  let game: ReturnType<typeof startEngineGame>;
  try {
    game = startEngineGame(5, {}, engine);
  } finally {
    weatherSeed.mockRestore();
  }
  const event = playThroughPitch(game, 184).findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing tracked pitch");
  expect(event).toMatchObject({ seq: 194, result: "reached_on_error", runs: 0, outs: 0 });
  expect(event.after.baseRunnerIds).toEqual([null, event.batterId, event.before.baseRunnerIds[1]]);
  const steps = event.recorded.steps;
  const pass = steps.find((s) => s.type === "threw" && s.to === 1);
  const miss = steps.find((s) => s.type === "misplayed" && s.how === "throw");
  const pickup = steps.findLast((s) => s.type === "fielded");
  if (pass?.type !== "threw" || miss?.type !== "misplayed" || !pickup)
    throw Error("Missing overthrow or recovery");
  expect(pass.path?.leaves).toBeNull();
  expect(miss.by).toBe(pass.by);
  expect([pass.tick, miss.tick, pickup.tick]).toEqual([109, 154, 329]);

  const director = new Director("realistic");
  director.enqueue([event]);
  const script = director.frame()!.script;
  const contact = contactOf(script);
  const loose = { miss: miss.tick / TICKS, pickup: pickup.tick / TICKS };
  const through = script.revealAt - contact;
  expect(through).toBeGreaterThan(372 / TICKS);
  for (const role of ["batter", "runner_2", "1B"]) {
    const actor = script.actors.find((a) => a.role === role)!;
    expect(actor.visible[0]).toBeLessThanOrEqual(contact + loose.miss);
    expect(actor.visible[1]).toBeGreaterThanOrEqual(script.revealAt);
  }
  expect(onAir(script, contact + loose.miss - 0.001).shot.includeRunners).toBeFalsy();
  expect(onAir(script, contact + loose.miss).shot.includeRunners).toBe(true);
  follow(script, pass.tick / TICKS, through, undefined, loose);
  for (let i = 0; i < 400 && !director.snapshot().canReplay; i++) director.advance(0.2);
  director.startReplay();
  expect(director.snapshot().clip?.kind).toBe("manual");
  follow(director.replay()!.script, pass.tick / TICKS, through, director, loose);
  // Suppress only the recorded miss, retaining the exact same ball and actors.
  const ordinary = {
    ...script,
    event: { ...event, recorded: { ...event.recorded, steps: steps.filter((s) => s !== miss) } },
  };
  const lens = (
    play: PlayScript,
    time: number,
    mode: "auto" | "infield_high" = "auto",
    replaying = false,
    explicit = false,
  ) => {
    const camera = new PerspectiveCamera(30, 390 / 488, 0.3, 900);
    const rig = new CameraRig(camera);
    const shot = explicit ? { kind: "behind_plate" as const, subject: "ball" as const } : undefined;
    rig.update({ script: play, time, replaying, shot }, mode, 1 / fps);
    return [camera.fov, ...camera.position.toArray(), ...camera.quaternion.toArray()];
  };
  for (const tick of [pass.tick, miss.tick - 1]) {
    const time = contact + tick / TICKS;
    for (const replaying of [false, true])
      expect(lens(script, time, "auto", replaying)).toEqual(
        lens(ordinary, time, "auto", replaying),
      );
  }
  const recovery = contact + loose.pickup;
  expect(lens(script, recovery, "infield_high")).toEqual(lens(ordinary, recovery, "infield_high"));
  expect(lens(script, recovery, "auto", true, true)).toEqual(
    lens(ordinary, recovery, "auto", true, true),
  );
}, 60000);

it("keeps the bouncing double and the batter in shot before the center fielder picks it up", () => {
  const event = playGame(11).events.find((e) => e.seq === 218);
  if (event?.kind !== "pitch" || event.result !== "double")
    throw Error("Expected the reported double");
  expect(event.recorded?.track).toBeUndefined();
  const director = new Director("realistic");
  director.enqueue([event]);
  const script = director.frame()!.script;
  const contact = contactOf(script);
  const pickup = script.ball.find((part) => part.t0 > contact && part.kind === "held");
  if (!pickup) throw Error("Missing pickup");
  expect(onAir(script, contact + 3.1).shot.includeRunners).toBe(true);
  expect(onAir(script, pickup.t0).shot.subject).toBe("CF");
  follow(script, 0.32, pickup.t0 - contact);
}, 60000);
