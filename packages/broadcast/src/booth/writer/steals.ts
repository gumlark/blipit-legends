import type { StealEvent } from "@feat/gameplay/context/playEvents";

import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { asItHappens } from "./context";
import { pbp } from "./context";
import { PRIORITY } from "./context";
import * as RES from "./phrases/results";
import { OUT_NUMBER } from "./playFacts";
import { settledState } from "./playFacts";
import { outAtHome } from "./playFacts";
import { runnerWord } from "./playFacts";
import { finalCall } from "./runCalls";
import type { Tokens } from "./tokens";
import { flag } from "./tokens";
import { viewTokens } from "./tokens";
import { buildView } from "./view";
import { secondsFor } from "./words";

const BASE = ["first", "second", "third"] as const;

/** Names the out at home. A recording is used when one exists. Otherwise one sentence is said. */
export const homeOutCall = (
  booth: Booth,
  tokens: Tokens,
  maxSeconds = booth.available,
): BoothLine[] => {
  // A generic "caught stealing" never says it was at the plate.
  const bank = RES.STEAL.out.filter((line) => line.includes("{base}") || line.includes("{ifHome}"));
  const said = booth.deck.draw(
    bank,
    { ...tokens, base: "home", ifHome: flag(true), runner: tokens.runner ?? "the runner" },
    { maxSeconds },
  );
  if (said) return pbp(said, "excited", PRIORITY.call);
  return [
    {
      speaker: "play_by_play",
      text: "Out at home!",
      energy: "excited",
      priority: PRIORITY.call,
      unrecorded: true,
    },
  ];
};

export const stealResult = (booth: Booth, event: StealEvent): BoothLine[] => {
  const view = buildView(settledState(event));
  const move = event.moves.find((m) => (event.success ? m.to !== m.from : m.to === "out"));
  const target = event.success ? move?.to : move?.outAt;
  const atHome = target === "home" || target === 3 || Boolean(outAtHome(event));
  const runner = runnerWord(event, move?.playerId);
  const tokens: Tokens = {
    ...viewTokens(view),
    runner,
    base: atHome ? "home" : typeof target === "number" && target < 3 ? BASE[target] : undefined,
    ifHome: flag(atHome && !event.success),
    outNumber: OUT_NUMBER[event.before.outs + event.outs] || undefined,
  };
  const bank = event.success ? RES.STEAL.safe : RES.STEAL.out;
  const lines =
    event.success || !atHome
      ? pbp(
          booth.deck.draw(bank, tokens, { maxSeconds: booth.available }),
          "excited",
          PRIORITY.call,
        )
      : homeOutCall(booth, tokens);
  if (event.endsGame)
    return [...lines, ...finalCall(booth, event, tokens, booth.available - secondsFor(lines))];
  if (event.endsHalf) {
    lines.push(
      ...pbp(booth.deck.draw(RES.LAST_OUT.retired, tokens), "engaged", PRIORITY.setup - 1),
    );
  }
  return lines;
};

/** Runner breaks: everyone can see it, nobody knows how it ends. */
export const runnerGoes = (booth: Booth): BoothLine[] =>
  asItHappens(
    pbp(
      booth.deck.draw(RES.STEAL.go, {}, { maxSeconds: booth.available }),
      "excited",
      PRIORITY.call,
    ),
  );
