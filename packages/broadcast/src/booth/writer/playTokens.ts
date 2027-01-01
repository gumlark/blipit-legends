import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { battedBallOf } from "@feat/gameplay/context/playEvents";

import type { BattedBall, Booth } from "./context";
import { firstBaseOut } from "./firstBaseOut";
import { positionOf, positionWord, spokenPlayer } from "./names";
import * as PITCH from "./phrases/pitches";
import type { Whereabouts } from "./pitchSpot";
import { OUT_NUMBER, ROCKET_MPH, settledState } from "./playFacts";
import type { Tokens } from "./tokens";
import { flag, viewTokens } from "./tokens";
import type { BoothView } from "./view";
import { buildView } from "./view";
import { listOf, spell } from "./words";

export const TOWARD: Record<BattedBall["toward"], { field: string; side: string; chaser: string }> =
  {
    left: { field: "to left field", side: "to the left side", chaser: "the left fielder" },
    left_center: {
      field: "to left-center",
      side: "to the left side",
      chaser: "the center fielder",
    },
    center: { field: "to center field", side: "up the middle", chaser: "the center fielder" },
    right_center: {
      field: "to right-center",
      side: "to the right side",
      chaser: "the center fielder",
    },
    right: { field: "to right field", side: "to the right side", chaser: "the right fielder" },
  };

export const fielderName = (
  booth: Booth,
  view: BoothView,
  ball?: BattedBall,
): string | undefined => {
  const role = ball?.fielder;
  const position = role ? positionWord(role) : undefined;
  if (!role || !position) return undefined;
  const slot = view.state.lineupPositions[view.fielding]?.indexOf(role) ?? -1;
  const id = role === "P" ? view.pitcherId : view.state.lineupOrder[view.fielding]?.[slot];
  const player = id ? spokenPlayer(view.state, view.fielding, id) : null;
  if (!player?.named) return `the ${position}`;
  const introduce = booth.style === "radio" || booth.deck.roll("fielder") < 0.4;
  return introduce ? `the ${position} ${player.short}` : player.short;
};

export const ballTokens = (ball?: BattedBall): Tokens => ({
  toward: ball && TOWARD[ball.toward].field,
  towardSide: ball && TOWARD[ball.toward].side,
  ifCenter: flag(ball?.toward === "center"),
  ifGap: flag(ball?.toward === "left_center" || ball?.toward === "right_center"),
});

/** The player who made the putout can differ from the first fielder to touch the ball. */
const carriedBy = (event: PitchEvent) => {
  const out = event.recorded?.steps.find(
    (step) => step.type === "out" && step.out.id === event.batterId,
  );
  const id = out?.type === "out" && out.out.credit.at(-1);
  if (!id) return;
  const team = event.battingTeam === 0 ? 1 : 0;
  const position = positionWord(positionOf(event.before, team, id));
  const player = spokenPlayer(event.before, team, id);
  if (!position) return player.named ? player.short : undefined;
  return player.named ? `the ${position} ${player.short}` : `the ${position}`;
};

export const pitchTokens = (
  booth: Booth,
  view: BoothView,
  event: PitchEvent,
  ball?: BattedBall,
  { spot, dirt, corner }: Partial<Whereabouts> = {},
): Tokens => {
  const words = event.pitchType ? PITCH.PITCH_WORDS[event.pitchType] : [];
  const scored = event.moves.filter((m) => m.to === "home" && m.from !== "batter");
  const known = scored.flatMap((m) =>
    m.playerId ? [spokenPlayer(view.state, view.batting, m.playerId).short] : [],
  );
  const complete = known.length === scored.length;
  const grounder = event.contact === "weak_grounder" || event.contact === "hard_grounder";
  const left = event.moves.filter((m) => typeof m.to === "number").length;
  const force =
    event.result === "ground_out" && event.recorded
      ? firstBaseOut(event.batterId, event.recorded.steps)
      : undefined;
  // "The first baseman to first" is not a throw.
  const fielder =
    event.result === "ground_out" && (ball?.fielder === "1B" || ball?.fielder === "batter")
      ? undefined
      : fielderName(booth, view, ball);
  return {
    ...viewTokens(view),
    ...ballTokens(ball),
    fielder,
    pitch: words[Math.floor(booth.deck.roll("pitch") * words.length)],
    outNumber: (!booth.outsFollow && OUT_NUMBER[view.state.outs]) || undefined,
    runs: spell(event.runs),
    scorer: complete && known.length === 1 ? known[0] : undefined,
    scorers: complete && known.length > 1 ? listOf(known) : undefined,
    left: left > 0 ? spell(left) : undefined,
    tiedAt: spell(view.state.score[0]),
    carrier: force === "carried" && booth.style === "radio" ? carriedBy(event) : undefined,
    ifCarried: flag(force === "carried"),
    ifThrow: flag(force !== "carried"),
    ifUp: flag(force !== "carried" && force !== "knees"),
    ifGround: flag(grounder),
    ifAir: flag(!grounder && event.contact !== "bunt"),
    ifLow: flag(spot === "low"),
    ifHigh: flag(spot === "high"),
    ifInside: flag(spot === "inside"),
    ifOutside: flag(spot === "outside"),
    ifNoRuns: flag(event.runs === 0),
    ifRocket: flag((battedBallOf(event)?.exitVelocity ?? 0) >= ROCKET_MPH),
    ifSecond: flag(event.moves.some((m) => m.outAt === 1)),
    ifEmpty: flag(!event.before.baseLayout.some(Boolean)),
    ifMiddle: flag(spot === "middle"),
    ifCorner: flag(corner),
    ifDirt: flag(dirt),
  };
};

export const reactionTokens = (booth: Booth, event: PitchEvent): Tokens =>
  pitchTokens(booth, buildView(settledState(event)), event);
