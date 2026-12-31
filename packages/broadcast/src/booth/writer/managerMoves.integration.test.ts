import { expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { makeNamedMatchup, narrate } from "../testing/transcript";
import { MANAGER_STORY } from "./phrases/managerMoves";

it("the manager's moves come up in real games, with an answer, and never twice the same way", () => {
  const answers = new Map(Object.values(MANAGER_STORY).flatMap((pairs) => pairs));
  let told = 0;
  for (let seed = 1; seed <= 6 || (told <= 5 && seed <= 20); seed++) {
    const initial = makeNamedMatchup(seed);
    const beats = narrate(playGame(seed, initial).events, initial);
    const facts = beats.flatMap(({ lines }) =>
      lines.flatMap((line, i) => (answers.has(line.text) ? [[line.text, lines[i + 1]?.text]] : [])),
    );
    expect(new Set(facts.map(([fact]) => fact)).size).toBe(facts.length);
    facts.forEach(([fact, next]) => next && expect(next).toBe(answers.get(fact)));
    told += facts.length;
  }
  expect(told).toBeGreaterThan(5);
});
