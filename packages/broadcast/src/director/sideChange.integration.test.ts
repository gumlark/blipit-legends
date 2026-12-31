import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "../timeline/buildScript";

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

describe("Pictures at the change of sides", () => {
  it("stays wide when runners are on base", () => {
    const event = events.find(
      (e) => e.kind === "pitch" && e.endsHalf && !e.endsGame && e.before.baseLayout.some(Boolean),
    );
    if (!event) throw new Error("Missing third out with men on");
    const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
    expect(script.shots.at(-1)?.kind).toBe("wide");
    expect(script.duration - script.shots.at(-1)!.t).toBeCloseTo(4.5);
  });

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
