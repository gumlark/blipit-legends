import type { PlayEvent } from "@feat/gameplay/context/index";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { Director } from "./Director";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

let events: PlayEvent[];
beforeAll(async () => {
  events = await playEngineGame(42);
});

/** Said or heard only by somebody who knows how the play ended. */
const TELLS = {
  booth: ["result", "aftermath", "final", "half_break"],
  crowd: ["cheer", "roar", "applause", "groan", "boo"],
  organ: ["homerun", "strikeout", "run"],
} as const;

const tells = (kind: string, what: string): boolean =>
  kind in TELLS && (TELLS[kind as keyof typeof TELLS] as readonly string[]).includes(what);

describe("what happened, and what has been shown", () => {
  it.each(["brisk", "fast"] as const)(
    "at %s speed, sound and announcers wait until the play is shown",
    (pacing) => {
      const early: string[] = [];
      let told = 0;
      const director: Director = new Director(pacing, {
        onCue: (cue, { event, revealAt }) => {
          const what =
            cue.kind === "booth"
              ? cue.beat
              : cue.kind === "crowd"
                ? cue.reaction
                : cue.kind === "organ"
                  ? cue.piece
                  : "";
          if (!tells(cue.kind, what)) return;
          // The talk between innings belongs to the play before, which was shown already.
          if (what === "half_break" && cue.t < revealAt) return;
          told++;
          if (director.snapshot().revealedSeq < event.seq) early.push(`#${event.seq} ${what}`);
        },
      });
      let next = 0;
      while (next < events.length || !director.snapshot().settled) {
        if (director.snapshot().settled) {
          // The next pitch is asked for only once the last one has been shown.
          expect(director.snapshot().revealedSeq).toBe(next ? events[next - 1].seq : 0);
          director.enqueue([events[next++]]);
        }
        director.advance(0.25);
      }
      expect(early).toEqual([]);
      expect(told).toBeGreaterThan(events.length / 4);
    },
  );

  it("a view opened in the middle of a game is sent nothing that came before", () => {
    const onCue = vi.fn();
    const onScript = vi.fn();
    const seen = events[50].seq;
    const director = new Director("fast", { onCue, onScript }, seen);
    for (let step = 0; step < 100; step++) director.advance(0.25);
    expect(onScript).not.toHaveBeenCalled();
    expect(onCue).not.toHaveBeenCalled();
    expect(director.snapshot()).toMatchObject({ revealedSeq: seen, settled: true });
  });
});
