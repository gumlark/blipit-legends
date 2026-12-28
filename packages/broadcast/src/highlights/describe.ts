import { ordinal, playerName } from "../components/gameFacts";
import { homeRunTitle, resultText } from "../components/graphics/playText";
import type { ScorebugView } from "../components/scorebugView";
import { scorebugView, thirdOutView } from "../components/scorebugView";
import type { Highlight } from "./bestPlays";

export interface HighlightText {
  /** "Bottom of the 5th" */
  inning: string;
  /** What happened. Null until the picture has shown it. */
  title: string | null;
  /** Who is up, then who did it. */
  detail: string;
}

const nameOf = (play: Highlight, team: 0 | 1, id: string | null): string =>
  playerName(play.before, team, id);

const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const playTitle = (play: Highlight): string => {
  if (play.kind === "pickoff") {
    const { base, miss, result } = play.pickoff;
    const bag = ["first", "second", "third"][base - 1];
    if (result === "out") return `Picked off at ${bag}`;
    if (result === "excessDisengagement") return "Disengagement violation";
    if (result === "return") return `Back safely at ${bag}`;
    return miss === "drop" ? "Dropped pickoff throw" : "Wild pickoff throw";
  }
  return play.kind === "steal"
    ? play.success
      ? "Stolen base"
      : "Caught stealing"
    : play.result === "homerun"
      ? homeRunTitle(play.runs)
      : resultText(play);
};

const titleOf = (play: Highlight): string => {
  const title = playTitle(play);
  if (!play.endsGame) return title;
  const [away, home] = play.after.score;
  const walkOff = play.battingTeam === 1 && home > away && play.runs > 0;
  return walkOff ? `Walk-off ${lower(title)}` : `Final out: ${lower(title)}`;
};

const detailOf = (play: Highlight): string => {
  const team = play.battingTeam;
  if (play.kind === "pickoff") {
    const scorer = play.moves.find((move) => move.to === "home");
    if (scorer) return `${nameOf(play, team, scorer.playerId)} scores`;
    return nameOf(play, team, play.pickoff.runner);
  }
  if (play.kind === "steal")
    return nameOf(play, team, play.moves.find((m) => m.to !== m.from)?.playerId ?? null);
  const batter = nameOf(play, team, play.batterId);
  if (play.result === "strikeout" && play.pitcherId)
    return `${nameOf(play, (1 - team) as 0 | 1, play.pitcherId)} strikes out ${batter}`;
  if (play.outs > 0) return `${batter} batting`;
  if (play.result === "homerun" || play.runs === 0) return batter;
  return `${batter}, ${play.runs} ${play.runs === 1 ? "run scores" : "runs score"}`;
};

export const describeHighlight = (play: Highlight, revealed: boolean): HighlightText => ({
  inning: `${play.battingTeam === 0 ? "Top" : "Bottom"} of the ${ordinal(play.inning)}`,
  title: revealed ? titleOf(play) : null,
  detail: revealed ? detailOf(play) : `${nameOf(play, play.battingTeam, play.batterId)} batting`,
});

/** The scorebug as it stood: before the play, then after its outcome was known. */
export const scorebugThen = (play: Highlight, revealed: boolean): ScorebugView =>
  revealed ? (thirdOutView(play) ?? scorebugView(play.after)) : scorebugView(play.before);
