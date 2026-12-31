import "fake-indexeddb/auto";

import {
  advance,
  type BatPhysics,
  createGame,
  type Game,
  keepUp,
  openSaved,
  saveGame,
  startRunning,
} from "@blipit/engine";
import { expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGamePhysics } from "./physics";
import { setupFrom } from "./teams";

function roster() {
  const state = structuredClone(startEngineGame().view());
  for (const side of [0, 1] as const) {
    for (const [index, player] of Object.values(state.playerOverrides[side]).entries()) {
      player.physical = {
        heightCm: 177 + index,
        weightKg: 72 + index + side * 10,
        bulk: 0.35,
        softness: 0.2,
      };
    }
  }
  return setupFrom(state, 20);
}

function inPlay(game: Game, physics: BatPhysics) {
  let running = startRunning(game);
  for (let i = 0; i < 3000; i++) {
    const step = advance(running.game, { until: "tick", physics });
    running = keepUp(running, step);
    const phase = running.game.phase;
    if (phase.at === "live" && phase.play.tick > 1) return { running, play: phase.play };
  }
  throw Error("Missing a live ball");
}

it("fits every defender including the pitcher and uses the same measurements after reopening", async () => {
  const setup = roster();
  const actual = await loadGamePhysics();
  const lookup = vi.fn(actual.bodyFor!);
  const physics = { ...actual, bodyFor: lookup };
  const { running, play } = inPlay(createGame(setup), physics);
  expect(play.fielders).toHaveLength(9);
  expect(play.fielders.some((f) => f.spot === "P")).toBe(true);
  for (const f of play.fielders) {
    const fit = setup.teams[1].players[f.id].body;
    expect(fit).toBeDefined();
    expect(lookup).toHaveBeenCalledWith(fit);
  }
  expect(play.runners.length).toBeGreaterThan(0);
  for (const r of play.runners)
    expect(lookup).toHaveBeenCalledWith(setup.teams[0].players[r.id].body);
  const saved = JSON.stringify(saveGame(running));
  expect(saved).not.toContain("groundImpulse");
  const opened = openSaved(JSON.parse(saved));
  if (!opened.ok) throw Error(opened.why);
  lookup.mockClear();
  const next = advance(opened.running.game, { until: "pitch", physics });
  for (const f of play.fielders)
    expect(lookup).toHaveBeenCalledWith(setup.teams[1].players[f.id].body);
  // The save omits old camera rows. Compare all new rows and all game facts.
  const continuous = advance(running.game, { until: "pitch", physics: actual });
  for (const event of continuous.events) {
    if (event.type !== "playOver" || !event.track) continue;
    const track = event.track;
    const skipped = play.track?.rows.length ?? 0;
    event.track = {
      ...track,
      from: track.from + skipped * track.every,
      rows: track.rows.slice(skipped),
    };
  }
  expect(JSON.parse(JSON.stringify(next))).toEqual(JSON.parse(JSON.stringify(continuous)));
}, 30000);

it("retains differences in defensive speed, arm and fatigue at the same size", async () => {
  const physics = await loadGamePhysics();
  const sample = (fielding: number, speed: number, condition: number) => {
    const setup = roster();
    for (const player of Object.values(setup.teams[1].players)) {
      Object.assign(player.ratings, { speed, fielding });
      player.condition = condition;
    }
    return inPlay(createGame(setup), physics).play.fielders;
  };
  const fresh = sample(8, 8, 1);
  const tired = sample(8, 8, 0);
  const slow = sample(-8, -8, 1);
  for (const f of fresh) {
    for (const team of [tired, slow]) {
      const other = team.find((x) => x.spot === f.spot)!;
      expect(other.speed).toBeLessThan(f.speed);
      expect(other.arm).toBeLessThan(f.arm);
    }
  }
}, 30000);
