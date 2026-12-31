import type { NewGameStep } from "@feat/gameplay/context/engine";
import { expect, it } from "vitest";

import type { Session } from "./sessionType";
import { packStep, unpackStep } from "./stepPatch";

const from = {
  view: { inning: 1, teams: ["A", "B"], log: Array.from({ length: 50 }, (_, i) => `line ${i}`) },
  running: { now: { pitchNo: 4 } },
  closed: [],
} as never as Session;
const after = { ...from, view: { ...from.view, inning: 2 } } as Session;
const step = {
  game: after,
  lines: ["Strike one"],
  events: [{ kind: "session", seq: 1, before: from.view, after: after.view }],
} as never as NewGameStep;

it("brings back the same step from what changed, sent as text", () => {
  const packed = packStep(from, step);
  const sent = JSON.stringify(packed);
  expect(sent).not.toContain("line 7");
  const back = unpackStep(from, JSON.parse(sent));
  expect(back).toEqual(step);
  // What the step left alone is still the page's own.
  expect((back.game as Session).running).toBe(from.running);
  expect(back.game.view.teams).toBe(from.view.teams);
});
