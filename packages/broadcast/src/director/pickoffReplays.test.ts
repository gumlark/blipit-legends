import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it, vi } from "vitest";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { samplePlay } from "../timeline/samples.testHelper";
import { Director } from "./Director";

vi.mock("@feat/gameplay/engineAdapter/physics", () => ({ currentMovement: () => undefined }));
vi.mock("../timeline/buildScript", () => ({ buildPlayScript: vi.fn() }));
vi.mock("../timeline/stage", () => ({ stageAfter: () => null }));

vi.mocked(buildPlayScript).mockImplementation(
  (event) =>
    ({
      event,
      duration: 5,
      revealAt: 3,
      significance: 0,
      highlight: [1, 4],
      actors: [],
      ball: [],
      spareBalls: [],
      cues: [],
      shots: [],
      hit: null,
    }) satisfies PlayScript,
);

/** Two throws over in a row, before the same pitch. */
const throwOver = (seq: number) =>
  ({ ...samplePlay("ball"), kind: "pickoff", seq }) as unknown as PlayEvent;
const first = throwOver(1);
const second = throwOver(2);

describe("replaying a throw to a base", () => {
  it("shows the right one of two at the same count", () => {
    const director = new Director("realistic");
    for (const event of [first, second]) {
      director.enqueue([event]);
      director.skip();
      expect(director.snapshot().canReplay).toBe(true);
      director.startReplay();
      expect(director.frame()?.script.event).toBe(event);
      director.endReplay();
    }
  });

  it("clears the one before when a throw is skipped altogether", () => {
    const director = new Director("realistic");
    director.enqueue([first]);
    director.skip();
    expect(director.snapshot().canReplay).toBe(true);
    director.setPacing("instant");
    director.enqueue([second]);
    expect(director.snapshot().canReplay).toBe(false);
    expect(director.snapshot().revealedSeq).toBe(second.seq);
  });
});
