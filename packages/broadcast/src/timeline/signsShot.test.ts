import { castPlanned } from "@blipit/scene3d/renderer/cameras/casting";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";

const events = new Map<number, PlayEvent>();
beforeAll(async () => {
  const game = startEngineGame(4, {}, await loadGameEngine());
  for (let n = 0; n < 130; n++) {
    game.pitch();
    for (const event of game.events()) events.set(event.seq, event);
  }
});

const film = (pacing: "realistic" | "fast"): PlayScript[] => {
  let stage: Stage | null = null;
  return [...events.values()].map((event) => {
    const script = buildPlayScript(event, { stage, pacing, movement: currentMovement() });
    stage = stageAfter(script);
    return script;
  });
};

it("shows the catcher's signs now and then, all of them, and is back for the pitch", () => {
  const pitches = film("realistic").filter(({ event }) => event.kind === "pitch");
  const shown = pitches.filter(({ shots }) => shots.some(({ kind }) => kind === "signs"));
  expect(shown.length / pitches.length).toBeGreaterThan(0.12);
  expect(shown.length / pitches.length).toBeLessThan(0.4);
  for (const script of shown) {
    const { shots, actors, thrownAt } = script;
    const i = shots.findIndex(({ kind }) => kind === "signs");
    const [before, close, pitch] = shots.slice(i - 1, i + 2);
    expect(close.t - before.t).toBeGreaterThan(3.9);
    expect(pitch.kind).toBe("center_field");
    expect(thrownAt! - pitch.t).toBeGreaterThan(2.9);
    const catcher = actors.find(({ role }) => role === "C")!;
    const segment = catcher.segments.find(({ motion }) => motion === "catcher_signs")!;
    const signs = segment.params!.signs!;
    expect(segment.t0 + signs[0].at).toBeGreaterThan(close.t + 0.49);
    const last = signs[signs.length - 1];
    expect(segment.t0 + last.at + last.shown).toBeLessThan(pitch.t);
    // From past the pitcher, who would hide them from right behind.
    expect(castPlanned(script, i)).toMatch(/^(right|tight)_center$/);
  }
});

it("has no time for them on Fast", () => {
  const kinds = film("fast").flatMap(({ shots }) => shots.map(({ kind }) => kind));
  expect(kinds).not.toContain("signs");
});
