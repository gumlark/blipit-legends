import { expect, it } from "vitest";

import { advance, createGame, ENGINE_VERSION } from "../steps";
import { testSetup } from "../testing";
import { keepUp, openSaved, saveGame, startRunning } from "./index";

it.each([
  { engine: "31", continuedBy: [] },
  { engine: "30", continuedBy: ["31"] },
  { engine: "33", continuedBy: [] },
  { engine: "31", continuedBy: ["33"] },
])("keeps the original play when resuming $engine with history $continuedBy", (history) => {
  const running = startRunning(createGame(testSetup(37)));
  const saved = saveGame(keepUp(running, advance(running.game, { until: "pitch" })));
  expect(saved.format).toBe(2);
  const old = {
    ...saved,
    engine: history.engine,
    snapshot: { ...saved.snapshot!, ...history },
  };
  const original = structuredClone(old);
  const opened = openSaved(old);
  if (!opened.ok) throw new Error(opened.why);
  const resumed = saveGame(opened.running);
  expect(old).toEqual(original);
  expect(resumed).toEqual({
    ...old,
    snapshot: { ...old.snapshot, continuedBy: [...history.continuedBy, ENGINE_VERSION] },
  });
  const reopened = openSaved(resumed);
  if (!reopened.ok) throw new Error(reopened.why);
  expect(saveGame(reopened.running)).toEqual(resumed);
  expect(advance(reopened.running.game, { until: "pitch" })).toEqual(
    advance(opened.running.game, { until: "pitch" }),
  );
});
