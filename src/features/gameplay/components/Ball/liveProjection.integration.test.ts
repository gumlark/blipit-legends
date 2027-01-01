import { Director } from "@blipit/broadcast/classic";
import { distance, FIRST, SECOND } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { gameBeforePickoffs, startEngineGame } from "@test/helpers/engine";

import { TICKS_PER_SECOND } from "./constants";
import { project } from "./project";

function live(event: PlayEvent) {
  const calls: number[] = [];
  const director = new Director("realistic", {
    onCue(cue) {
      if (cue.kind === "booth" && cue.beat === "result") calls.push(cue.t);
    },
  });
  director.enqueue([event]);
  const { script, rate } = director.frame()!;
  expect(script.event).toBe(event);
  expect(rate).toBe(1);
  const release = script.ball.find((part) => part.kind === "flight")!.t0;
  // Drive the actual Director in viewer seconds, below its hidden-tab step limit.
  const at = (time: number) => {
    let remaining = time - director.frame()!.time;
    while (remaining > 0) {
      const step = Math.min(remaining, 1);
      director.advance(step);
      remaining -= step;
    }
    const frame = director.frame()!;
    expect(frame.time).toBeCloseTo(time, 6);
    return project(frame);
  };
  return { at, script, release, calls };
}

it("follows a taken pitch from measured release to the centre of the plate in real seconds", async () => {
  const game = startEngineGame(37, {}, await loadGameEngine());
  for (let i = 0; i < 30; i++) {
    game.pitch();
    const event = game.events().at(-1);
    if (event?.kind !== "pitch" || event.outcome !== "called_strike") continue;
    const flight = event.recorded?.flight;
    if (!flight?.crossing || !flight.crosses || !flight.release) continue;
    const { at, script, release } = live(event);
    expect(at(release).ball).toEqual(flight.release);
    // Nominal contact is half a metre ahead of the plate centre.
    expect(script.thrownAt! - release).toBeCloseTo(flight.arrives, 6);
    const ball = at(release + flight.crosses).ball!;
    expect(Math.hypot(...ball.map((v, n) => v - flight.crossing![n]))).toBeLessThan(0.1);
    return;
  }
  throw Error("No measured called strike in the opening 30 plays");
}, 45000);

// Play on until the public physics engine gives somebody a line-drive double.
async function lineDriveDouble() {
  const game = startEngineGame(23, {}, await loadGameEngine());
  const isDouble = (event?: PlayEvent) =>
    event?.kind === "pitch" && event.contact === "line_drive" && event.result === "double";
  for (let i = 0; i < 400 && !isDouble(game.events().at(-1)); i++) game.pitch();
  const event = game.events().at(-1)!;
  if (event.kind !== "pitch" || !event.recorded?.track) throw Error("Expected a recorded pitch");
  expect(event).toMatchObject({ contact: "line_drive", result: "double" });
  const recorded = event.recorded;
  const touches = recorded.steps.flatMap((step) =>
    step.type === "touched" && step.runner === event.batterId ? [step] : [],
  );
  const first = touches.find((step) => step.bag === 1)!;
  const second = touches.find((step) => step.bag === 2)!;
  const relay = recorded.steps.find((step) => step.type === "threw")!;
  return { event, recorded, first, second, relay };
}

it("keeps the same hitter through first, the turn, the throw back and the call at second", async () => {
  const { event, recorded, first, second, relay } = await lineDriveDouble();
  const { at, script, release, calls } = live(event);
  const contact = contactOf(script);
  expect(contact - release).toBeCloseTo(recorded.flight.arrives + (recorded.launch?.after ?? 0), 5);
  const when = (tick: number) => contact + tick / TICKS_PER_SECOND;
  const runner = (time: number) => {
    const hitters = at(time).actors.filter(
      (actor) => actor.playerId === event.batterId && actor.team === event.battingTeam,
    );
    expect(hitters).toHaveLength(1);
    expect(hitters[0]).toMatchObject({ role: "batter", offense: true });
    return hitters[0].at;
  };
  const gaps = [0.25, 0.5, 0.75, 1].map((f) => distance(runner(when(first.tick * f)), FIRST));
  for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
  expect(gaps[3]).toBeLessThan(5);
  const round = runner(when((first.tick + second.tick) / 2));
  expect(distance(round, FIRST)).toBeGreaterThan(gaps[3]);
  expect(distance(round, SECOND)).toBeLessThan(distance(FIRST, SECOND));
  expect(distance(runner(when(second.tick)), SECOND)).toBeLessThan(0.02);
  expect(calls).toEqual([]);

  const back = script.ball.find(
    (part) => part.kind === "flight" && Math.abs(part.t0 - when(relay.tick)) < 0.001,
  );
  expect(back).toBeDefined();
  expect(project({ script, time: (back!.t0 + back!.t1) / 2 }).ball).toBeDefined();
  expect(script.revealAt).toBeGreaterThanOrEqual(when(second.tick));
  at(script.revealAt + 0.1);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toBeCloseTo(script.revealAt + 0.05, 6);
  // Brisk and Fast change the wall clock rate, never the order of bag touches.
  for (const [pace, rate] of [
    ["brisk", 1.1],
    ["fast", 1.9],
  ] as const) {
    const fast = new Director(pace);
    fast.enqueue([event]);
    const initial = fast.frame()!;
    const hit = contactOf(initial.script);
    const total = hit + second.tick / TICKS_PER_SECOND;
    let elapsed = 0;
    while (elapsed < total / rate) {
      const seconds = Math.min(0.25, total / rate - elapsed);
      fast.advance(seconds);
      elapsed += seconds;
    }
    const frame = fast.frame()!;
    expect(frame.time).toBeCloseTo(total, 5);
    const actor = project(frame).actors.find(({ playerId }) => playerId === event.batterId)!;
    expect(distance(actor.at, SECOND)).toBeLessThan(0.02);
  }
}, 45000);

it("keeps the runner on the recorded return to first without another pitch", () => {
  const game = gameBeforePickoffs(
    ([{ pickoff }]) => pickoff.base === 1 && pickoff.result === "return",
  );
  game.pitch();
  const event = game.events().at(-1)!;
  if (event.kind !== "pickoff") throw Error("Expected a pickoff");
  const { pickoff } = event;
  expect(pickoff).toMatchObject({ base: 1, result: "return" });
  const { at, script, release } = live(event);
  expect(script.thrownAt).toBeUndefined();
  const firstMove = release - pickoff.releaseTick / TICKS_PER_SECOND;
  const gap = (tick: number) => {
    const runner = at(firstMove + tick / TICKS_PER_SECOND).actors.find(
      (a) => a.role === "runner_1",
    )!;
    expect(runner).toMatchObject({
      team: event.battingTeam,
      playerId: pickoff.runner,
      offense: true,
    });
    return distance(runner.at, FIRST);
  };
  const lead = gap(0);
  expect(gap(pickoff.returnTick)).toBeLessThan(lead);
});
