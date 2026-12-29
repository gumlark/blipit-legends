import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import { outOnHit } from "../../timeline/onHits";
import type { BoothLine } from "../types";
import type { BoothRequest } from "../types";
import type { Energy } from "../types";
import { ADVANCE_SECONDS } from "./advances";
import { advanceLine } from "./advances";
import { hasAdvance } from "./advances";
import { isRunAndOut } from "./advances";
import { outBehindTheRun } from "./advances";
import { outOnFly } from "./advances";
import { runnerToo } from "./advances";
import * as closePitch from "./closePitch";
import type { Booth } from "./context";
import { pbp } from "./context";
import { PRIORITY } from "./context";
import { reply } from "./context";
import { countCall } from "./countCalls";
import { fallsIn } from "./hits";
import { hasNewsOnHit } from "./hits";
import { newsOnHit } from "./hits";
import { drawOutcome } from "./outcomes";
import { callEnergy } from "./outcomes";
import { afterTheOuts } from "./outs";
import { GREAT_PLAY } from "./phrases/greatPlays";
import * as RES from "./phrases/results";
import { whereabouts } from "./pitchSpot";
import { settledState } from "./playFacts";
import { outAtHome } from "./playFacts";
import { runnerWord } from "./playFacts";
import { LAST_OUT_SECONDS } from "./playFacts";
import { swings } from "./playFacts";
import { pitchTokens } from "./playTokens";
import { scoreBank } from "./runCalls";
import { scoringLines } from "./runCalls";
import { finalCall } from "./runCalls";
import { seriesWon } from "./series";
import { homeOutCall } from "./steals";
import { buildView } from "./view";
import { secondsFor } from "./words";

const sayHitByPitch = (energy: Energy): BoothLine[] => [
  {
    speaker: "play_by_play",
    text: "Hit by the pitch.",
    energy,
    priority: PRIORITY.call,
    unrecorded: true,
  },
];

const SHORT = { maxSeconds: 2.5, strict: true };

/** A home run needs no hurry: nobody pitches while the hitter goes around the bases. */
const TROT_SECONDS = 1.5;

/** Time kept free for saying that a run came in. */
const RUN_SECONDS = 1.6;

export const pitchResult = (
  booth: Booth,
  event: PitchEvent,
  request: BoothRequest,
): BoothLine[] => {
  const { ball, close, shownAgain } = request;
  const view = buildView(settledState(event));
  const talker = event.result ? null : closePitch.wantsRemark(booth, request);
  const where = whereabouts(event, close, !!talker || (!!close && !!shownAgain));
  const tokens = pitchTokens(booth, view, event, ball, where);
  if (!event.result) {
    const thrownOut = outAtHome(event);
    if (thrownOut) {
      const lines = homeOutCall(booth, {
        ...tokens,
        runner: runnerWord(event, thrownOut.playerId),
      });
      if (event.endsHalf) {
        lines.push(
          ...pbp(booth.deck.draw(RES.LAST_OUT.retired, tokens), "engaged", PRIORITY.setup - 1),
        );
      }
      return lines;
    }
    const call = countCall(booth, event, tokens, where);
    if (!talker) return call;
    const said = closePitch.remark(booth, talker, request, booth.available - secondsFor(call));
    return call.length ? [...call, ...reply(said)] : said;
  }

  const { deck, available } = booth;
  // With a run in, who scored matters more than the catch.
  const great = event.runs === 0 && !outOnFly(event) ? ball?.great : null;
  const energy = great && great !== "turn" ? "electric" : callEnergy(event);
  const walkOff = event.endsGame && event.battingTeam === 1 && event.runs > 0;
  const scoring = event.runs > 0 && !walkOff && event.result !== "homerun";
  // Leave room to say that a run came in, and for the score too when it ties the game or
  // changes the lead.
  const moved = hasAdvance(event);
  const news = !walkOff && hasNewsOnHit(event);
  // An out on the bases can be the last one, and then who won has to be heard as well.
  const ending = event.endsGame ? LAST_OUT_SECONDS : 0;
  const spare =
    event.result === "homerun" ? -TROT_SECONDS : moved || news ? ADVANCE_SECONDS + ending : 0;
  const room = !scoring ? spare : swings(event) && available > 5 ? RUN_SECONDS + 2.4 : RUN_SECONDS;
  const special = great
    ? deck.draw(GREAT_PLAY[great], tokens, {
        maxSeconds:
          available - (event.endsHalf || event.endsGame ? LAST_OUT_SECONDS : Math.max(0, spare)),
      })
    : null;
  // A winning run is the whole call, whatever was said about the catch.
  const isCaught = booth.caught === event.seq && !walkOff;
  const last = event.endsHalf || event.endsGame ? LAST_OUT_SECONDS : 0;
  const rest = walkOff
    ? undefined
    : afterTheOuts(booth, event, { tokens, maxSeconds: available - last });
  const isCalled = isCaught || rest !== undefined;
  const outcome = isCaught ? runnerToo(booth, event, available - room) : rest;
  const between = isCalled ? null : fallsIn(booth, event, available - room);
  const plain = () => drawOutcome(deck, event, tokens, available - room);
  let lines = pbp(
    isCalled ? (outcome ?? null) : (special ?? between ?? plain()),
    between ? "excited" : energy,
    PRIORITY.call,
  );
  // Only the single says what it was worth.
  if (between && event.result !== "single") lines.push(...pbp(plain(), energy, PRIORITY.call));
  if (!lines.length && event.recorded?.call === "hitBatter") lines = sayHitByPitch(energy);
  // A third strike or a fourth ball that got away can also cost a runner at the plate.
  const cutDown = event.outcome === "in_play" ? undefined : outAtHome(event);
  if (cutDown) {
    const runner = runnerWord(event, cutDown.playerId);
    lines.push(...homeOutCall(booth, { ...tokens, runner }, available - secondsFor(lines)));
  }
  const play = event.result && RES.RUN_IN_ONE[event.result as keyof typeof RES.RUN_IN_ONE];
  if (
    scoring &&
    play &&
    !isCalled &&
    !isRunAndOut(event) &&
    available - secondsFor(lines) < RUN_SECONDS
  ) {
    booth.sinceReset = 0;
    const tail = RES.RUN_IN_ONE_TAIL[event.runs === 1 ? "one" : "many"];
    const both = pbp(deck.draw(tail, { ...tokens, play }), energy, PRIORITY.call);
    // Not everything is recorded in one breath. Then the play itself comes first.
    if (both.length) lines = both;
    else {
      const bank = RES.SCORING[event.runs === 1 ? "one" : "many"];
      const words = [...lines.map(({ text }) => text), deck.draw(bank, tokens)];
      lines = pbp(words.filter(Boolean).join(" "), energy, PRIORITY.call);
    }
    if (event.endsGame) {
      if (news) lines.push(...newsOnHit(booth, view, event, tokens, SHORT.maxSeconds));
      return [...lines, ...finalCall(booth, event, tokens, booth.available - secondsFor(lines))];
    }
    // A tie or a new leader is worth running late for.
    const late = [
      swings(event) ? deck.draw(scoreBank(event), tokens, SHORT) : null,
      // So is an out on the bases.
      ...(outOnHit(event) ? newsOnHit(booth, view, event, tokens, SHORT.maxSeconds) : []).map(
        ({ text }) => text,
      ),
    ].filter(Boolean);
    return late.length && lines.length
      ? [{ ...lines[0], text: [lines[0].text, ...late].join(" ") }]
      : lines;
  }
  if (walkOff) return [...lines, ...seriesWon(booth, event.after, available - secondsFor(lines))];
  if (event.runs > 0) {
    booth.sinceReset = 0;
    if (isRunAndOut(event)) lines.push(...outBehindTheRun(booth, tokens));
    lines.push(...scoringLines(booth, event, tokens, available - secondsFor(lines)));
  }
  if (news) {
    const left = available - ending - secondsFor(lines);
    lines.push(...newsOnHit(booth, view, event, tokens, left));
  }
  if (moved) {
    lines.push(...advanceLine(booth, view, event, tokens, available - secondsFor(lines)));
  }
  if (event.endsGame)
    return [...lines, ...finalCall(booth, event, tokens, booth.available - secondsFor(lines))];
  if (event.endsHalf) {
    const bank = tokens.left
      ? [...RES.LAST_OUT.stranded, ...RES.LAST_OUT.retired]
      : RES.LAST_OUT.retired;
    lines.push(...pbp(deck.draw(bank, tokens), "engaged", PRIORITY.setup - 1));
  }
  return lines;
};
