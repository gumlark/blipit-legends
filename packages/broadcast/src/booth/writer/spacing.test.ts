import { expect, it } from "vitest";

import type { BoothLine } from "../types";
import { spaceOut } from "./spacing";

const line = (text: string, extra: Partial<BoothLine> = {}): BoothLine => ({
  text,
  speaker: "play_by_play",
  priority: 6,
  energy: "calm",
  ...extra,
});

it("keeps the opening on cue and gives the listener a second thought without breaking an exchange", () => {
  const opening = line("No score.");
  const answer = line("I did.", { reply: true, speaker: "color" });
  const [score, question, reply, hitter] = spaceOut(
    [line("Did you see that?"), answer, line("Here comes Cole.")],
    24,
    [opening],
  );
  expect(score.startMs).toBeUndefined();
  expect(question.startMs).toBeGreaterThan(1000);
  expect(reply.startMs).toBeUndefined();
  expect(hitter.startMs).toBeGreaterThan(question.startMs! + 2000);
  expect(hitter.startMs).toBeLessThan(21000);
});

it("never pushes a deadline or adds a pause when the call only just fits", () => {
  const short = line("Two down.");
  const urgent = line("Runner goes!", { within: 300 });
  expect(spaceOut([short], 4)[0].startMs).toBeUndefined();
  expect(spaceOut([urgent], 16)[0].startMs).toBeUndefined();
});
