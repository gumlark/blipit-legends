import type { State } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import type { BoothLine } from "../types";
import type { BoothRequest } from "../types";
import type { Energy } from "../types";
import { runnerGoes as tagsUp } from "./advances";
import type { BattedBall } from "./context";
import type { Booth } from "./context";
import { asItHappens } from "./context";
import { pbp } from "./context";
import { PRIORITY } from "./context";
import { reply } from "./context";
import { CONTACT } from "./phrases/contact";
import { FLIGHT_RADIO } from "./phrases/contact";
import { CHASE } from "./phrases/greatPlays";
import { GREAT_PLAY } from "./phrases/greatPlays";
import * as RES from "./phrases/results";
import { OUT_NUMBER } from "./playFacts";
import { ROCKET_MPH } from "./playFacts";
import { TOWARD } from "./playTokens";
import { fielderName } from "./playTokens";
import { ballTokens } from "./playTokens";
import { flag } from "./tokens";
import { viewTokens } from "./tokens";
import { buildView } from "./view";
import { secondsFor } from "./words";

type Contact = NonNullable<PitchEvent["contact"]>;

/** Seconds from the bat to the first out of the quickest double plays, and a little more. */
const BEFORE_THE_OUT = 2.4;

/** How often he follows the fielder too, when somebody has to run for it. */
const CHASE_SHARE = 0.6;

/** The ball is off the bat. Takes no outcome on purpose, so it cannot give one away. */
export const contact = (
  booth: Booth,
  presented: State,
  kind: Contact,
  ball?: BattedBall,
  rising = false,
): BoothLine[] => {
  const view = buildView(presented);
  const tokens = {
    ...viewTokens(view),
    ...ballTokens(ball),
    // Outfielder in the ball's path, whoever ends up with it.
    fielder: ball && TOWARD[ball.toward].chaser,
  };
  const energy: Energy =
    kind === "deep_fly" ? "excited" : kind === "line_drive" ? "excited" : "engaged";
  // They may go for two, so he keeps it short on any ground ball that lets them.
  const grounder = kind === "weak_grounder" || kind === "hard_grounder";
  const forTwo = grounder && Boolean(presented.baseLayout[0]) && presented.outs < 2;
  const maxSeconds = Math.min(booth.available, forTwo ? BEFORE_THE_OUT : Infinity);
  // The engine groups low liners with grounders. An upward launch can still be
  // snared before its first bounce. Keep the same words whether or not it is.
  const bank =
    grounder && rising
      ? kind === "hard_grounder"
        ? ["Hit sharply.", "That one's ripped {toward}!"]
        : ["In the air.", "Hit in the air."]
      : CONTACT[kind];
  const call = booth.deck.draw(bank, tokens, { maxSeconds });
  const flight =
    booth.style === "radio" && booth.available > 4
      ? booth.deck.draw(FLIGHT_RADIO[kind] ?? [], tokens)
      : null;
  const lines = asItHappens(pbp(flight ? `${call} ${flight}` : call, energy, PRIORITY.call));
  const left = booth.available - secondsFor(lines) - 0.3;
  if (!lines.length || !ball?.chased || flight || booth.deck.roll("chase") > CHASE_SHARE)
    return lines;
  const chase = booth.deck.draw(CHASE, tokens, { maxSeconds: left, strict: true });
  return [...lines, ...reply(pbp(chase, "excited", PRIORITY.call))];
};

/** "Murphy is retired." is a fine second half of a call, but nobody hears a catch in it. */
const tellsOfTheCatch = (words: string): boolean => !/^(\{\w+\})?\{batter\} is retired/.test(words);

/** The catch itself, called when it is made. What the runners do with it is still to be seen. */
export const catchMade = (
  booth: Booth,
  event: Pick<PitchEvent, "before" | "seq" | "contact" | "recorded">,
  ball?: BattedBall,
  tagging?: BoothRequest["tagging"],
): BoothLine[] => {
  const view = buildView(event.before);
  const tokens = {
    ...viewTokens(view),
    ...ballTokens(ball),
    fielder: fielderName(booth, view, ball),
    outNumber: (!booth.outsFollow && OUT_NUMBER[event.before.outs + 1]) || undefined,
    ifRocket: flag((event.recorded?.launch?.speed ?? 0) >= ROCKET_MPH * 0.44704),
  };
  const { deck, available: maxSeconds } = booth;
  // A later throw or double play can never be known at the catch.
  const great =
    ball?.great && ["run", "snag", "leap", "dive"].includes(ball.great) ? ball.great : null;
  const special = great ? deck.draw(GREAT_PLAY[great], tokens, { maxSeconds }) : null;
  const goes = special ? [] : tagsUp(booth, tagging, maxSeconds);
  if (goes.length) {
    booth.caught = booth.going = event.seq;
    return goes;
  }
  const { contact } = event;
  const plain =
    contact === "pop_up" || contact === "bunt"
      ? "pop_out"
      : contact === "line_drive" || contact === "weak_grounder" || contact === "hard_grounder"
        ? "line_out"
        : "fly_out";
  const lines = pbp(
    special ?? deck.draw(RES.RESULT[plain].filter(tellsOfTheCatch), tokens, { maxSeconds }),
    great ? "electric" : "engaged",
    PRIORITY.call,
  );
  if (lines.length) booth.caught = event.seq;
  return lines;
};
