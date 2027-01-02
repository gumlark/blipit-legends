import "fake-indexeddb/auto";

import { advance } from "@blipit/engine";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { start } from "@feat/gameplay/engineAdapter/simulation";
import { expect, it } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import { stateFor } from "./matchup";

it.each(["batting", "pitching"])("keeps the same arm for one %s practice session", async (mode) => {
  const team = makeTeam({ id: "ct_a", name: "Home", roster: rosterOf("ct_a") });
  const state = stateFor({
    team,
    ...(mode === "pitching" && { battingTeam: team }),
    pitcherId: team.roster.pitchers[0]!.id,
    batterId: team.roster.lineup[0]!.id,
  });
  const physics = await loadGamePhysics();
  const day = 0;
  const practice = practiceGame(state, day, physics);
  const plan = { kind: practice.kinds[0]!, target: { x: 0.15, y: -0.2 } };
  const first = practice.pitch(1, plan);
  const second = practice.pitch(2, plan);
  // A new day and one fewer pitch give the same delivery seed. Only form differs.
  const next = practiceGame(state, day + 1, physics).pitch(1, plan);
  expect(next.flight).not.toEqual(second.flight);
  expect(first.flight).not.toEqual(second.flight);
  expect(practice.pitch(1, plan).flight).toEqual(first.flight);

  for (const [index, pitch] of [first, second].entries()) {
    // A real first pitch with this delivery seed and the same outing, without the practice adapter.
    const session = start(state, day + index + 1);
    const { game } = advance(session.running.game, { until: "phase", physics });
    expect(game.phase.at).toBe("set");
    game.phase = { at: "delivery", plan };
    game.setup = { ...game.setup, pitcherFormSeed: day };
    const thrown = advance(game, { until: "phase", physics }).game.phase;
    if (thrown.at !== "flight") throw new Error("Expected the called pitch");
    expect(pitch.flight).toEqual(thrown.flight);
    const taken = pitch.answer({ swing: false });
    expect(taken.recorded?.flight).toEqual(thrown.flight);
    expect(taken.before.balls + taken.before.strikes).toBe(0);
  }
});
