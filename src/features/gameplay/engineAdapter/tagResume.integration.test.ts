import "fake-indexeddb/auto";

import {
  advance,
  type BatPhysics,
  ENGINE_VERSION,
  type GameEvent,
  keepUp,
  openSaved,
  type Running,
  type SavedGame,
  saveGame,
} from "@blipit/engine";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGamePhysics } from "./physics";
import { loadGameEngine } from "./session";

const tagCall = (events: GameEvent[]) =>
  events
    .flatMap((e) => (e.type === "playOver" ? (e.track?.calls ?? []) : []))
    .find((c) => c.kind === "tag" && c.arrivalTick !== undefined && c.tagPoint);

const persisted = (running: Running): SavedGame => JSON.parse(JSON.stringify(saveGame(running)));

// Find a tag against a runner arriving at the base. Replay just that pitch
// one tick at a time so the checkpoint is inside the stroke, before contact.
async function findStroke(physics: BatPhysics) {
  const engine = await loadGameEngine();
  // About one game in eight has one. A change in the engine moves them to other games.
  for (const seed of [12, 40, 54, 56, 60, 62, 64, 65]) {
    let running = startEngineGame(seed, {}, engine).session().running;
    for (let i = 0; i < 300 && running.game.phase.at !== "final"; i++) {
      const pitch = advance(running.game, { physics, until: "pitch" });
      let live = running;
      running = keepUp(running, pitch);
      const call = tagCall(pitch.events);
      if (!call) continue;
      // Allow for the pitch phases before the live-ball clock starts.
      for (let j = 0; j < call.contactTick + 10; j++) {
        live = keepUp(live, advance(live.game, { physics, until: "tick" }));
        const { phase } = live.game;
        if (phase.at !== "live") continue;
        const { fielders, tick } = phase.play;
        if (tick + 1 >= call.contactTick) break;
        const defender = fielders.find((f) => f.id === call.by);
        const tag = defender?.tag;
        if (tag?.began === tick && tag.runner === call.runner)
          return { live, tag, call, skid: !!defender?.skid, result: persisted(running) };
      }
    }
  }
  throw Error("Expected a tag in progress before a measured base call");
}

const reopen = (saved: SavedGame): Running => {
  const opened = openSaved(saved);
  if (!opened.ok) throw Error(opened.why);
  return opened.running;
};

it("keeps Rapier glove travel and the base call when reopening mid-tag", async () => {
  const physics = await loadGamePhysics();
  const { live, call, tag, skid, result } = await findStroke(physics);
  const saved = persisted(live);
  const restored = reopen(saved);
  expect(restored.game.continuedBy).toEqual([]);
  if (!physics.tagArm) throw Error("Expected the loaded joint motion");
  const samples = skid ? physics.tagArm.skid : physics.tagArm.standing;
  const [x, y, z] = tag.offset;
  expect(Math.hypot(x, y - (skid ? 0.39 : 0.92), z)).toBeCloseTo(samples[1], 8);

  const next = advance(restored.game, { physics, until: "tick" });
  const { phase } = next.game;
  if (phase.at !== "live") throw Error("Expected the swipe to continue");
  const moved = phase.play.fielders.find((f) => f.id === call.by)?.tag;
  expect(moved?.began).toBe(tag.began);
  const [a, b, c] = moved!.offset;
  expect(Math.hypot(a - x, b - y, c - z)).toBeCloseTo(samples[2] - samples[1], 8);

  const resume = advance(restored.game, { physics, until: "pitch" });
  expect(tagCall(resume.events)).toEqual(call);
  expect(persisted(keepUp(restored, resume))).toStrictEqual(result);

  // Version 5 had an offset and a possession tick, but no stroke start.
  if (saved.snapshot?.phase.at !== "live") throw Error("Expected a mid-play save");
  saved.engine = saved.snapshot.engine = "5";
  for (const f of saved.snapshot.phase.play.fielders) if (f.tag) delete f.tag.began;
  const legacy = reopen(saved);
  expect(legacy.game.continuedBy).toEqual([ENGINE_VERSION]);
  const continued = advance(legacy.game, { physics, until: "tick" }).game.phase;
  if (continued.at !== "live") throw Error("Expected the legacy swipe to continue");
  expect(continued.play.fielders.find((f) => f.id === call.by)?.tag?.began).toBe(tag.since);
});
