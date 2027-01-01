import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it, vi } from "vitest";

import { Director, REPLAY_COMES_IN } from "./Director";
import { madeUpEvent, madeUpScript } from "./madeUp.testHelper";

vi.mock("../timeline/buildScript", () => ({
  buildPlayScript: (event: PlayEvent) => madeUpScript(event),
}));
vi.mock("@feat/gameplay/engineAdapter/physics", () => ({ currentMovement: vi.fn() }));
vi.mock("../timeline/pregame", () => ({ buildPregame: () => null, isUntouched: () => false }));
vi.mock("../timeline/stage", () => ({ stageAfter: () => null }));
vi.mock("../timeline/intoBigNet", () => ({ isOnTime: () => true, thudFromNet: () => null }));

const out = madeUpEvent(7, { endsHalf: true, result: "strikeout" });
const next = madeUpEvent(8);

const atBreak = () => {
  const director = new Director(
    "realistic",
    {
      onOver: (script) => [
        { script, from: script.revealAt - 1, to: script.revealAt, rate: 0.5, look: "replay" },
      ],
    },
    out.seq - 1,
  );
  director.enqueue([out]);
  for (let i = 0; i < 200 && director.snapshot().canSkip; i++) director.advance(0.25);
  expect(director.snapshot()).toMatchObject({ revealedSeq: out.seq, replayComing: true });
  return director;
};

describe("Changing sides", () => {
  it("keeps the simulator waiting through the third-out wipe and automatic replay", () => {
    const director = atBreak();
    expect(director.snapshot().settled).toBe(false);
    director.advance(REPLAY_COMES_IN + 0.01);
    expect(director.snapshot()).toMatchObject({ replaying: true, settled: false });
    for (let i = 0; i < 12 && director.snapshot().replaying; i++) director.advance(0.25);
    expect(director.snapshot()).toMatchObject({ replaying: false, settled: true });
    director.startReplay();
    expect(director.snapshot()).toMatchObject({ replaying: true, settled: true });
  });

  it("does not start a queued half under the replay or skip its first pitch", () => {
    const director = atBreak();
    director.advance(REPLAY_COMES_IN + 0.01);
    director.enqueue([next]);
    director.skip();
    expect(director.frame()?.script.event).toBe(out);
    expect(director.snapshot()).toMatchObject({ revealedSeq: out.seq, settled: false });
    director.advance(0.05);
    expect(director.frame()?.script.event).toBe(next);
    expect(director.frame()?.time).toBeLessThan(0.1);
    expect(director.snapshot().revealedSeq).toBe(out.seq);
  });

  it.each(["skip", "fast", "instant", "pause", "decision"] as const)(
    "releases the break on %s",
    (action) => {
      const director = atBreak();
      if (action !== "decision") director.advance(REPLAY_COMES_IN + 0.01);
      if (action === "skip") director.skip();
      else if (action === "pause") director.setPaused(true);
      else if (action === "decision") director.dropAutoReplay();
      else director.setPacing(action);
      expect(director.snapshot()).toMatchObject({
        settled: true,
        replayComing: false,
        replaying: false,
      });
    },
  );
});
