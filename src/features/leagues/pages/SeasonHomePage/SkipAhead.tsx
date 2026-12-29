import * as React from "react";

import type { PlayAheadProgress } from "@feat/league/storage/leagueStore";
import { playAhead } from "@feat/league/storage/leagueStore";
import { GameActionBtn } from "@feat/leagues/components/styles";
import { mayReplayLeftGames } from "@feat/leagues/utils/leftGames";
import { problemText } from "@feat/space/problemText";
import { useConfirmation } from "@shared/components/ConfirmWindow/useConfirmation";
import Icon from "@shared/components/Icon";
import { appLog } from "@shared/utils/logger";

import {
  GameActionRow,
  SeasonProgress,
  SimulateError,
  SkipAheadMsg,
  SkipAheadSection,
} from "./styles";

const DAYS_IN_WEEK = 7;

/** What to ask first, or null for a week without a team of the player's own. */
const questionFor = (
  days: number | undefined,
  { managesTeam, stopsBefore }: Pick<Props, "managesTeam" | "stopsBefore">,
) => {
  if (days !== undefined) {
    return managesTeam
      ? {
          title: "Play a week?",
          message: "This also plays your team's games this week, without you managing them.",
          confirmLabel: "Play a week",
        }
      : null;
  }
  const games = `This plays all the games that are left${stopsBefore ? ` before the ${stopsBefore}` : ""}`;
  const confirmLabel = `Play to the ${stopsBefore ?? "end"}`;
  return {
    title: `${confirmLabel}?`,
    message: managesTeam
      ? `${games}, including your team's, without you managing them.`
      : `${games}.`,
    confirmLabel,
  };
};

const countGames = (count: number): string => `${count} ${count === 1 ? "game" : "games"}`;

interface Props {
  seasonId: string;
  managesTeam: boolean;
  /** Playoff games are played one at a time, so skipping stops before them. Null without any. */
  stopsBefore?: "final" | "playoffs" | null;
  /** Game days left, today included. */
  daysLeft: number;
  /** Something else is being simulated. */
  disabled: boolean;
  /** Told when nothing else may be simulated, and when it may again. */
  onBusy: (busy: boolean) => void;
  /** Told once the player has answered every question and games are played. */
  onStart: () => void;
}

/** Plays a week or the rest of the season in one go, and shows how far it is. */
const SkipAhead: React.FunctionComponent<Props> = ({
  seasonId,
  managesTeam,
  stopsBefore = null,
  daysLeft,
  disabled,
  onBusy,
  onStart,
}) => {
  const { ask, confirmation } = useConfirmation();
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [progress, setProgress] = React.useState<PlayAheadProgress | null>(null);
  const [stopping, setStopping] = React.useState(false);
  const [result, setResult] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const runRef = React.useRef<AbortController | null>(null);
  const progressRef = React.useRef<HTMLParagraphElement>(null);
  const statusRef = React.useRef<HTMLParagraphElement>(null);

  // Nobody could stop it from another page, so leaving this one does.
  React.useLayoutEffect(() => () => runRef.current?.abort(), [seasonId]);
  // The date changes during play, but a question about a different week is no longer valid.
  React.useLayoutEffect(() => {
    if (!isPlaying) runRef.current?.abort();
  }, [daysLeft, managesTeam, stopsBefore, isPlaying]);

  // The button that had the focus is gone. Not to Stop, where holding Enter would end the run.
  React.useEffect(() => {
    if (isPlaying) progressRef.current?.focus();
  }, [isPlaying]);
  React.useEffect(() => {
    if (result !== null) statusRef.current?.focus();
  }, [result]);

  // What came of it is old news once something else is simulated.
  React.useEffect(() => {
    if (!disabled) return;
    setResult(null);
    setError(null);
  }, [disabled]);

  const play = async (days?: number) => {
    if (runRef.current) return;
    // Reserve this run before either question, but leave its opener focusable.
    const run = new AbortController();
    runRef.current = run;
    let busy = false;
    try {
      const question = questionFor(days, { managesTeam, stopsBefore });
      if (question && !(await ask(question, run.signal))) return;
      if (run.signal.aborted) return;
      busy = true;
      onBusy(true);
      // Every team's games are played, so no team is the player's here.
      const allowed = await mayReplayLeftGames({ seasonId, userSeasonTeamId: null }, (q) =>
        ask(q, run.signal),
      );
      if (!allowed || run.signal.aborted) return;
      setResult(null);
      setError(null);
      onStart();
      setIsPlaying(true);
      const { gamesSimulated } = await playAhead({
        seasonId,
        days,
        signal: run.signal,
        onProgress: setProgress,
      });
      const verb = run.signal.aborted ? "Stopped after" : "Played";
      setResult(`${verb} ${countGames(gamesSimulated)}.`);
    } catch (err: unknown) {
      appLog.error("[SkipAhead] could not play on:", err);
      setError(problemText(err, "Unable to simulate games. Please try again."));
    } finally {
      runRef.current = null;
      setIsPlaying(false);
      setProgress(null);
      setStopping(false);
      if (busy) onBusy(false);
    }
  };

  const stop = () => {
    runRef.current?.abort();
    setStopping(true);
  };

  const progressText = progress
    ? `Played ${progress.played} of ${countGames(progress.total)}`
    : "Starting…";

  return (
    <SkipAheadSection>
      {isPlaying ? (
        <div data-testid="skip-ahead-progress">
          <SkipAheadMsg ref={progressRef} tabIndex={-1}>
            {progressText}
          </SkipAheadMsg>
          <SeasonProgress
            value={progress?.played ?? 0}
            max={progress?.total ?? 1}
            aria-label={progressText}
          />
          <GameActionRow>
            <GameActionBtn
              type="button"
              onClick={stop}
              aria-disabled={stopping}
              data-testid="skip-ahead-stop-button"
            >
              Stop
            </GameActionBtn>
          </GameActionRow>
        </div>
      ) : (
        <GameActionRow>
          {daysLeft > DAYS_IN_WEEK && (
            <GameActionBtn
              type="button"
              onClick={() => void play(DAYS_IN_WEEK)}
              disabled={disabled}
              data-testid="play-week-button"
            >
              <Icon name="skip" /> Play a week
            </GameActionBtn>
          )}
          <GameActionBtn
            type="button"
            onClick={() => void play()}
            disabled={disabled}
            data-testid="play-to-end-button"
          >
            <Icon name="skip" /> Play to the {stopsBefore ?? "end"}
          </GameActionBtn>
        </GameActionRow>
      )}
      {/* Always there, because screen readers miss a message that arrives with its element. */}
      <SkipAheadMsg ref={statusRef} tabIndex={-1} role="status">
        {stopping ? "Stopping after this game…" : result}
      </SkipAheadMsg>
      {error !== null && <SimulateError>{error}</SimulateError>}
      {confirmation}
    </SkipAheadSection>
  );
};

export default SkipAhead;
