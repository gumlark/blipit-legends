import type { Advance, Game, Launch, PitchFlight, SwingAnswer } from "../contract";
import type { BatPhysics } from "../physics";
import { startPlay } from "../steps/play";
import { batterId, dice, emit, fielding, go, pitcherNow, startWork } from "../steps/work";

export interface RecordedContact {
  flight: PitchFlight;
  swing: Extract<SwingAnswer, { swing: true }>;
  launch: Launch;
}

/** Set up the recorded contact only. All fielding, throws, running and rulings happen live. */
export const replayContact = (
  before: Game,
  { flight, swing, launch }: RecordedContact,
  physics: BatPhysics,
): Advance => {
  const work = startWork(before);
  const { game } = work;
  if (game.phase.at !== "between" || game.now.inning < 1 || game.now.going !== null)
    throw new Error("Expected a pitch with no runner going");
  game.now.pitchNo++;
  const batter = batterId(game);
  const mound = game.now.teams[fielding(game)];
  mound.pitches++;
  mound.thisHalf = (mound.thisHalf ?? 0) + 1;
  emit(work, { type: "pitch", batter, pitcher: pitcherNow(game).id, flight });
  emit(work, { type: "swing", batter, answer: swing });
  emit(work, { type: "contact", batter, launch });
  const play = startPlay(
    game,
    dice(game),
    {
      start: "contact",
      flight: flight.arrives + (launch.after ?? 0),
      launch,
      going: null,
      batterRuns: true,
      bunt: false,
      away: null,
      outs: [],
    },
    true,
    physics,
  );
  go(work, {
    at: "live",
    play,
    count: null,
    decided: null,
    pitch: { flight, call: "inPlay", correct: true },
  });
  return work;
};
