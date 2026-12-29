import * as React from "react";

import { scheduledTimeOfDay } from "@blipit/league";
import type { SeasonGameRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { GameActionBtn } from "@feat/leagues/components/styles";
import type { KeptLeagueGame } from "@feat/leagues/storage/keptLeagueGame";
import { seasonTeamNames } from "@feat/leagues/utils/seasonTeamNames";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import type { TeamWithLogo } from "@feat/teamLogos/logoTeam";
import Icon from "@shared/components/Icon";
import { TIME_OF_DAY_LABELS } from "@shared/utils/timeOfDay";

import {
  AdvanceReadyMsg,
  GameActionRow,
  NextGameHeading,
  NextGameMatchup,
  NextGameSection,
  NextGameSide,
  SimulateButton,
} from "./styles";

interface Props {
  ref: React.Ref<HTMLElement>;
  /** The next game of the player's team, or null when it has played them all. */
  game: SeasonGameRecord | null;
  seasonTeams: readonly SeasonTeamRecord[];
  logos: ReadonlyMap<string, TeamWithLogo>;
  /** How the game was left, or null when it was never begun. */
  kept: KeptLeagueGame | null;
  /** What follows the regular season, or null without any. */
  playoffs: "final" | "playoffs" | null;
  /** The season has come to the day of this game. */
  isReady: boolean;
  /** This game, or the days up to the one after it, are being simulated. */
  isAutoSimulating: boolean;
  disabled: boolean;
  onPlay: (choice: "manage" | "watch") => void;
  onAutoSimulate: () => void;
}

const statusText = ({
  game,
  kept,
  playoffs,
  isReady,
}: Pick<Props, "game" | "kept" | "playoffs" | "isReady">): string => {
  if (!game) {
    const after = playoffs && ` The ${playoffs} can start once the other teams have too.`;
    return `Your team has played all its regular season games.${after ?? ""}`;
  }
  if (!isReady) return "Other games come first.";
  return kept ? `Your next game waits in inning ${kept.inning}.` : "Your next game is ready!";
};

/** The game that the player's team plays next, with the ways to play it once its day has come. */
const NextGame: React.FunctionComponent<Props> = ({
  ref,
  game,
  seasonTeams,
  logos,
  kept,
  playoffs,
  isReady,
  isAutoSimulating,
  disabled,
  onPlay,
  onAutoSimulate,
}) => {
  const headingId = React.useId();

  const sideOf = (id: string, runs: number | undefined) => {
    const team = seasonTeams.find((other) => other.id === id);
    return (
      <NextGameSide>
        <TeamLogo team={logos.get(id)} size={32} />
        <span>{team && seasonTeamNames(team).full}</span>
        {runs !== undefined && <strong>{runs}</strong>}
      </NextGameSide>
    );
  };

  return (
    <NextGameSection ref={ref} tabIndex={-1} aria-labelledby={headingId} data-testid="next-game">
      <NextGameHeading id={headingId}>
        Your next game
        {game && (
          <span>
            Day {game.gameDay + 1} · {TIME_OF_DAY_LABELS[scheduledTimeOfDay(game.derivedSeed)]}
          </span>
        )}
      </NextGameHeading>
      {game && (
        <NextGameMatchup data-testid="next-game-matchup" data-game-id={game.id}>
          {sideOf(game.awaySeasonTeamId, kept?.score[0])}
          <span>at</span>
          {sideOf(game.homeSeasonTeamId, kept?.score[1])}
        </NextGameMatchup>
      )}
      {/* Apart from the game, because screen readers miss a message that arrives with its element. */}
      <AdvanceReadyMsg role="status" data-testid="next-game-ready-msg">
        {statusText({ game, kept, playoffs, isReady })}
      </AdvanceReadyMsg>
      {game && (isReady || isAutoSimulating) && (
        <GameActionRow data-testid="next-game-action-row">
          <SimulateButton
            type="button"
            onClick={() => onPlay("manage")}
            disabled={disabled}
            aria-label={`${kept?.choice === "manage" ? "Continue" : "Play"} next game in Manager Mode`}
            data-testid="play-next-game-button"
          >
            <Icon name="play" />{" "}
            {kept?.choice === "manage" ? "Continue in Manager Mode" : "Play in Manager Mode"}
          </SimulateButton>
          <GameActionBtn
            type="button"
            $variant="secondary"
            onClick={() => onPlay("watch")}
            disabled={disabled}
            aria-label={
              kept?.choice === "watch" ? "Continue watching next game" : "Watch next game"
            }
            data-testid="watch-next-game-button"
          >
            <Icon name="watch" /> {kept?.choice === "watch" ? "Continue watching" : "Watch"}
          </GameActionBtn>
          <GameActionBtn
            type="button"
            $variant="secondary"
            onClick={onAutoSimulate}
            disabled={disabled}
            aria-busy={isAutoSimulating}
            aria-label={isAutoSimulating ? "Auto-simulating game…" : "Auto-simulate next game"}
            data-testid="auto-sim-next-game-button"
          >
            {!isAutoSimulating && <Icon name="skip" />}{" "}
            {isAutoSimulating ? "Simulating…" : "Auto-simulate"}
          </GameActionBtn>
        </GameActionRow>
      )}
    </NextGameSection>
  );
};

export default NextGame;
