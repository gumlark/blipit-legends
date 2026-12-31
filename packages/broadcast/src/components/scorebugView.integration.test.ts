import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { EMPTY_HISTORY } from "./graphics/atBatHistory";
import { buildGraphics } from "./graphics/buildGraphics";
import { pitchReading } from "./scorebugView";

it("reads every pitch of an engine session, the ones with a steal too", async () => {
  const kinds = new Set<PlayEvent["kind"]>();
  for (const play of await playEngineGame(3)) {
    const thrown = play.kind === "pitch" && play.outcome !== "intentional_walk";
    if (!thrown && play.kind !== "steal") {
      expect(pitchReading(play)).toBeNull();
      continue;
    }
    kinds.add(play.kind);
    expect(pitchReading(play)).toMatch(/^\d+ mph [A-Z]/);
    const card = buildGraphics(play, EMPTY_HISTORY).find(({ kind }) => kind === "pitch");
    // The score box names it already.
    if (card) expect(card.detail).toBeNull();
  }
  expect([...kinds].sort()).toEqual(["pitch", "steal"]);
});
