import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it, vi } from "vitest";

import type { PlayScript } from "../timeline/playScript";
import type { DirectorListener } from "./Director";
import { Director, REPLAY_COMES_IN } from "./Director";
import { madeUpEvents, madeUpScript } from "./madeUp.testHelper";

vi.mock("../timeline/buildScript", () => ({
  buildPlayScript: (event: PlayEvent) => madeUpScript(event),
}));
vi.mock("@feat/gameplay/engineAdapter/physics", () => ({ currentMovement: vi.fn() }));
vi.mock("../timeline/pregame", () => ({ buildPregame: () => null, isUntouched: () => false }));
vi.mock("../timeline/stage", () => ({ stageAfter: () => null }));
vi.mock("../timeline/intoBigNet", () => ({ isOnTime: () => true, thudFromNet: () => null }));

const events = madeUpEvents(8);
/** Two looks at every play, one second each at half speed. */
const replayOf = (script: PlayScript) =>
  [0, 1].map(() => ({ script, from: 1, to: 3, rate: 0.5, look: "replay" as const }));

describe("The director's automatic replays", () => {
  /** Shows one big play to its end, with another waiting behind it. */
  const afterBigPlay = (listener: DirectorListener = {}) => {
    const at = 3;
    const director = new Director(
      "realistic",
      { onOver: replayOf, ...listener },
      events[at].seq - 1,
    );
    director.enqueue([events[at]]);
    while (!director.snapshot().replayComing && director.snapshot().canSkip) director.advance(0.05);
    expect(director.snapshot().replayComing).toBe(true);
    return { director, next: events[at + 1] };
  };
  const bring = (director: Director) => {
    director.advance(REPLAY_COMES_IN + 0.01);
    expect(director.snapshot().clip?.kind).toBe("auto");
  };

  it("starts once the play is over, and the next play waits for it without losing time", () => {
    const { director, next } = afterBigPlay();
    expect(director.snapshot().settled).toBe(true);
    bring(director);
    director.enqueue([next]);
    let seconds = 0;
    while (director.snapshot().replaying && seconds < 30) {
      director.advance(0.05);
      seconds += 0.05;
    }
    expect(seconds).toBeLessThan(17);
    expect(director.frame()?.script.event).toBe(next);
    expect(director.frame()?.time).toBeLessThan(0.1);
  });

  it("keeps the last picture up until the wipe has covered it", () => {
    const { director, next } = afterBigPlay();
    director.enqueue([next]);
    expect(director.frame()?.script.event).toBe(events[3]);
    director.dropAutoReplay();
    director.advance(0.05);
    expect(director.frame()?.script.event).toBe(next);
  });

  it("never comes back for the same play, nor in a queue", () => {
    const onOver = vi.fn(replayOf);
    const { director } = afterBigPlay({ onOver });
    bring(director);
    director.dropAutoReplay();
    for (let i = 0; i < 100; i++) director.advance(0.1);
    expect(onOver).toHaveBeenCalledTimes(1);
    expect(director.snapshot()).toMatchObject({ replaying: false, replayComing: false });
  });

  it("ends at once when dropped, before or during it, and says whether there was one", () => {
    const early = afterBigPlay().director;
    expect(early.dropAutoReplay()).toBe(true);
    expect(early.snapshot().replayComing).toBe(false);
    const { director } = afterBigPlay();
    bring(director);
    expect(director.dropAutoReplay()).toBe(true);
    expect(director.snapshot()).toMatchObject({ replaying: false, clip: null });
    expect(director.dropAutoReplay()).toBe(false);
  });

  it("leaves a replay the viewer asked for alone", () => {
    const { director } = afterBigPlay();
    director.dropAutoReplay();
    director.startReplay();
    expect(director.dropAutoReplay()).toBe(false);
    expect(director.snapshot().clip?.kind).toBe("manual");
  });

  it.each(["fast", "instant"] as const)("stops when the speed changes to %s", (pacing) => {
    const { director } = afterBigPlay();
    bring(director);
    director.setPacing(pacing);
    expect(director.snapshot()).toMatchObject({ replaying: false, replayComing: false });
  });

  it("ends when the game is paused, even halfway through its wipe", () => {
    const { director } = afterBigPlay();
    director.setPaused(true);
    expect(director.snapshot()).toMatchObject({ replaying: false, replayComing: false });
  });

  it("is all that a skip ends: the play waiting behind it is still shown", () => {
    const { director, next } = afterBigPlay();
    bring(director);
    director.enqueue([next]);
    director.skip();
    director.advance(0.05);
    expect(director.frame()?.script.event).toBe(next);
    expect(director.snapshot().settled).toBe(false);
  });

  it("is skipped by a skip, and does not silence the announcers", () => {
    const onFlush = vi.fn();
    const { director } = afterBigPlay({ onFlush });
    bring(director);
    expect(onFlush).not.toHaveBeenCalled();
    director.skip();
    expect(director.snapshot().replaying).toBe(false);
  });
});
