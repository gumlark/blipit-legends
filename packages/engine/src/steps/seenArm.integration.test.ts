import { loadPhysics } from "@gumlark/blipit-physics";
import { expect, it } from "vitest";

import type { Game } from "../contract";
import type { BatPhysics } from "../physics";
import { awardFirst } from "../referee";
import { keepUp, openSaved, saveGame, startRunning } from "../save";
import { testSetup } from "../testing";
import { advance, createGame } from "./index";
import { batterId } from "./work";

const ready = () => {
  const start = startRunning(createGame(testSetup(27)));
  const running = keepUp(start, advance(start.game, { until: "phase" }));
  expect(running.game.phase.at).toBe("set");
  const { game } = running;
  game.phase = { at: "delivery", plan: { kind: "slider", target: { x: 0.3, y: -0.6 } } };
  Object.assign(game.now.teams[1], { pitches: 36, battersFaced: 9, thisHalf: 24 });
  return running;
};
const thrown = (game: Game, physics?: BatPhysics) => {
  const step = advance(game, { until: "phase", physics });
  if (step.game.phase.at !== "flight") throw new Error("Expected the slider in flight");
  return step.game.phase.flight;
};

it("recognizes the arm from actual previous pitches without changing what was thrown", () => {
  const { game } = ready();
  const team = game.now.teams[1];
  const hitter = batterId(game);
  const first = thrown(game);
  team.facedOnPitches = [hitter];
  const next = thrown(game);
  expect(next.seen).not.toEqual(first.seen);
  expect({ ...next, seen: first.seen }).toEqual(first);
  team.facedOnPitches = [game.now.teams[0].batting[1]!];
  expect(thrown(game)).toEqual(first);
});

it("only remembers a turn against the pitcher who delivered to this batter", () => {
  const { game } = ready();
  const hitter = batterId(game);
  const ruling = awardFirst(game.now, hitter, game.now.teams[1].fielders.P, "intentionalWalk");
  game.phase = { at: "dead", ruling, pitch: null, play: null };
  const complete = () => advance(game, { until: "phase" }).game.now.teams[1];
  expect(complete().facedOnPitches ?? []).toEqual([]);
  game.now.thrown = [{ kind: "slider", spot: { x: 0.9, y: 1.1 }, call: "ball" }];
  expect(complete().facedOnPitches).toEqual([hitter]);
  game.now.teams[1].facedOnPitches = [hitter, hitter];
  expect(complete().facedOnPitches).toEqual([hitter, hitter]);
});

it("applies the loaded workload before release and preserves a pitch already in flight", () => {
  const running = ready();
  const { game } = running;
  game.now.teams[1].facedOnPitches = [batterId(game)];
  const reopened = openSaved(JSON.parse(JSON.stringify(saveGame(running))));
  if (!reopened.ok) throw new Error(reopened.why);
  const step = advance(game, { until: "phase" });
  expect(advance(reopened.running.game, { until: "phase" })).toEqual(step);
  const inFlight = saveGame(keepUp(running, step));
  const old = structuredClone(inFlight);
  old.engine = "31";
  old.snapshot!.engine = "31";
  delete old.snapshot!.now.teams[1].thisHalf;
  delete old.snapshot!.now.teams[1].facedOnPitches;
  const loaded = openSaved(old);
  if (!loaded.ok) throw new Error(loaded.why);
  expect(loaded.running.current).toEqual(inFlight.current);
  expect(loaded.running.game.phase).toEqual(step.game.phase);
  expect(advance(loaded.running.game, { until: "phase" }).game.phase).toEqual(
    advance(step.game, { until: "phase" }).game.phase,
  );
  const tired = thrown(game);
  game.now.teams[1].thisHalf = 0;
  const fresh = thrown(game);
  expect(fresh.speed).toBeGreaterThan(tired.speed);
});

it("rejects invalid or inflated history, and clears the previous arm on a change", () => {
  const running = ready();
  const team = running.game.now.teams[1];
  const id = batterId(running.game);
  for (const history of [
    [id, id, id],
    ["unknown"],
    ["constructor"],
    [team.fielders.P],
    [42],
    null,
    {},
  ]) {
    const saved = structuredClone(saveGame(running));
    Object.assign(saved.snapshot!.now.teams[1], { facedOnPitches: history });
    expect(openSaved(saved).ok).toBe(false);
  }
  for (const invalid of [
    { pitches: 1.5 },
    { battersFaced: -1 },
    { battersFaced: 0, facedOnPitches: [id] },
    { pitches: 0, thisHalf: 0, facedOnPitches: [id] },
  ]) {
    const saved = structuredClone(saveGame(running));
    Object.assign(saved.snapshot!.now.teams[1], invalid);
    expect(openSaved(saved).ok).toBe(false);
  }
  running.game.phase = { at: "between" };
  team.facedOnPitches = [id];
  const changed = advance(running.game, {
    until: "now",
    orders: [{ do: "changePitcher", side: 1, in: team.bullpen[0]! }],
  });
  expect(changed.game.now.teams[1].fielders.P).toBe(team.bullpen[0]);
  expect(changed.game.now.teams[1].facedOnPitches ?? []).toEqual([]);
});

it("replays the same physical slider after a reload and limits familiarity to the batter's read", async () => {
  const physics = await loadPhysics();
  const running = ready();
  const { game } = running;
  const team = game.now.teams[1];
  const hitter = batterId(game);
  const first = thrown(game, physics);
  expect(first.releaseVelocity).toBeDefined();
  expect(first.tracked).toBeDefined();
  team.facedOnPitches = [hitter, hitter];
  const familiar = thrown(game, physics);
  expect(familiar.seen).not.toEqual(first.seen);
  expect(familiar.tracked).not.toEqual(first.tracked);
  expect({ ...familiar, seen: first.seen, tracked: first.tracked }).toEqual(first);
  const opened = openSaved(JSON.parse(JSON.stringify(saveGame(running))));
  if (!opened.ok) throw new Error(opened.why);
  expect(thrown(opened.running.game, physics)).toEqual(familiar);
  team.thisHalf = 0;
  expect(thrown(game, physics).speed).toBeGreaterThan(familiar.speed);
});
