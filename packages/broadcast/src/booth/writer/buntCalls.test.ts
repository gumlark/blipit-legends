import { repositoryPath } from "@blipit/testing/paths";
import type { PitchEvent, RecordedPitch } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeState } from "@test/helpers/gameplay";

import type { ClipLibrary } from "../recorded/library";
import { createClipLibrary } from "../recorded/library";
import { createCommentaryWriter } from "./index";

const attempt = (call: "foul" | "swingingStrike", strikes: number, balls = 0): PitchEvent => {
  const before = makeState({ balls, strikes });
  const out = strikes === 2;
  return {
    kind: "pitch",
    seq: 1,
    before,
    after: out ? { ...before, balls: 0, strikes: 0, outs: 1 } : { ...before, strikes: strikes + 1 },
    inning: 1,
    battingTeam: 0,
    batterId: "b1",
    pitcherId: null,
    pitchType: null,
    location: null,
    outcome: call === "foul" ? "foul" : "swinging_strike",
    swung: false,
    contact: null,
    result: out ? "strikeout" : null,
    recorded: {
      flight: {
        kind: "curveball",
        speed: 35,
        arrives: 0.48,
        spot: { x: 0, y: 0 },
        seen: { x: 0, y: 0 },
      },
      call,
      swing: { swing: "bunt" },
      launch: null,
      path: null,
      track: null,
      steps: [],
    },
    moves: out ? [{ playerId: "b1", from: "batter", to: "out" }] : [],
    outs: out ? 1 : 0,
    runs: 0,
    endsHalf: false,
    endsGame: false,
  };
};

const starter = async () => {
  const path = repositoryPath("public/broadcast/booth/manifest.json");
  vi.stubGlobal("fetch", async () => new Response(readFileSync(path)));
  const library = createClipLibrary("/");
  await library.ready();
  return library;
};

afterEach(() => vi.unstubAllGlobals());

describe.each(["radio", "television"] as const)("%s bunt calls", (style) => {
  const say = (event: PitchEvent, library?: ClipLibrary, available = 5) => {
    const writer = createCommentaryWriter(undefined, library);
    writer.reset(event.before);
    return writer.write({
      beat: "result",
      event,
      style,
      available,
      significance: 0.4,
      presented: event.after,
    });
  };

  it.each([
    ["swingingStrike", "Missed it."],
    ["foul", "Foul ball."],
  ] as const)("uses the starter recordings for a %s and its actual count", async (call, lead) => {
    const library = await starter();
    for (const [balls, first] of ["Oh", "One", "Two", "Three"].entries()) {
      for (const [strikes, last] of ["one", "two", "out"].entries()) {
        const event = attempt(call, strikes, balls);
        const ending = strikes === 2 ? "Strike three!" : `${first} and ${last}.`;
        const text = `${lead} ${ending}`;
        const clips = library.find("play_by_play", text);
        expect(clips).toHaveLength(2);
        expect(clips?.some((clip) => library.isName(clip))).toBe(false);
        expect(say(event, library)).toMatchObject([{ speaker: "play_by_play", text, clips }]);
        expect(say(event)).toMatchObject([{ text }]);
        const short = strikes === 2 ? ending : lead;
        expect(say(event, library, 0.8)).toMatchObject([
          { text: short, clips: library.find("play_by_play", short) },
        ]);
      }
    }
  });

  it("does not turn a called strike or an ordinary swing into a bunt", () => {
    const event = attempt("swingingStrike", 2);
    const other = (call: RecordedPitch["call"], swing: RecordedPitch["swing"]): PitchEvent => ({
      ...event,
      outcome: call === "calledStrike" ? "called_strike" : "swinging_strike",
      swung: swing.swing === true,
      recorded: { ...event.recorded!, call, swing },
    });
    for (const pitch of [
      other("calledStrike", { swing: false }),
      other("swingingStrike", { swing: true, at: 0.49, aim: { x: 0, y: 0 } }),
    ]) {
      const legacy = say({ ...pitch, recorded: undefined });
      expect(legacy.length).toBeGreaterThan(0);
      expect(say(pitch)).toEqual(legacy);
    }
  });
});
