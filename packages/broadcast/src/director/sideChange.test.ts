import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "../timeline/buildScript";
import { Director, REPLAY_COMES_IN } from "./Director";

let events: PlayEvent[];
beforeAll(() => {
  events = playGame(42).events;
});

const thirdOut = (strikeout: boolean) => {
  const event = events.find(
    (e) =>
      e.kind === "pitch" &&
      e.endsHalf &&
      !e.endsGame &&
      !e.before.baseLayout.some(Boolean) &&
      (strikeout ? e.result === "strikeout" : e.outcome === "in_play"),
  );
  if (!event) throw new Error("Missing third out");
  return event;
};

const atBreak = () => {
  const out = thirdOut(true);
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
    const out = director.snapshot().revealed!;
    const next = events[events.indexOf(out) + 1];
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

  it("stays wide when runners are on base", () => {
    const event = events.find(
      (e) => e.kind === "pitch" && e.endsHalf && !e.endsGame && e.before.baseLayout.some(Boolean),
    );
    if (!event) throw new Error("Missing third out with men on");
    const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
    expect(script.shots.at(-1)?.kind).toBe("wide");
    expect(script.duration - script.shots.at(-1)!.t).toBeCloseTo(4.5);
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

  it.each([true, false])(
    "shows the departing defense without lengthening the break (strikeout %s)",
    (strikeout) => {
      const event = thirdOut(strikeout);
      const film = (pacing: "realistic" | "brisk" | "fast", fromStands = false) =>
        buildPlayScript(event, { stage: null, pacing, fromStands });
      const live = film("realistic");
      const [reaction, wide] = live.shots.slice(-2);
      expect(reaction.kind).toBe("player_close");
      const last = live.ball.at(-1);
      expect(reaction.subject).toBe(strikeout ? "P" : last?.kind === "held" ? last.by : null);
      expect(reaction.t).toBeGreaterThan(live.revealAt);
      expect(wide.kind).toBe("wide");
      expect(wide.t - reaction.t).toBeCloseTo(2);
      expect(live.duration - reaction.t).toBeCloseTo(4.5);
      expect(live.duration).toBeCloseTo(film("realistic", true).duration);
      for (const shorter of [film("brisk"), film("fast"), film("realistic", true)]) {
        expect(shorter.shots.at(-1)?.kind).toBe("wide");
        expect(shorter.shots.at(-2)?.subject).not.toBe(reaction.subject);
      }
    },
  );
});
