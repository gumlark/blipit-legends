import * as React from "react";

import { divisionsOf, hasPlayoffs } from "@blipit/league";
import { advanceSeason, simulateGame, simulateNextDay } from "@feat/league/storage/leagueStore";
import type { SeasonGameRecord } from "@feat/league/storage/types";
import AbandonedSeason from "@feat/leagues/components/AbandonedSeason";
import LeagueChampions from "@feat/leagues/components/LeagueChampions";
import NextSeasonButton from "@feat/leagues/components/NextSeasonButton";
import { NextSteps, StepLink } from "@feat/leagues/components/NextSeasonButton/styles";
import Playoffs from "@feat/leagues/components/Playoffs";
import SeasonRecap from "@feat/leagues/components/SeasonRecap";
import SeasonStandings from "@feat/leagues/components/SeasonStandings";
import { SeasonContextProvider, useSeasonContext } from "@feat/leagues/context/SeasonContext";
import { usePlayoffs } from "@feat/leagues/hooks/usePlayoffs";
import { useSeasonLogos } from "@feat/leagues/hooks/useSeasonLogos";
import { useStoredRecords } from "@feat/leagues/hooks/useStoredRecords";
import { keptLeagueGame } from "@feat/leagues/storage/keptLeagueGame";
import { leagueWayBack } from "@feat/leagues/utils/leagueWayBack";
import { mayReplayLeftGames } from "@feat/leagues/utils/leftGames";
import { nextGameOf } from "@feat/leagues/utils/nextGameOf";
import { playoffsWord } from "@feat/leagues/utils/playoffNames";
import { seasonProgressOf } from "@feat/leagues/utils/seasonProgress";
import { simulationProblem } from "@feat/leagues/utils/simulationProblem";
import { problemText } from "@feat/space/problemText";
import EmptyState from "@shared/components/EmptyState";
import Icon from "@shared/components/Icon";
import { BackBtn, PageContainer, PageHeader } from "@shared/components/PageLayout/styles";
import { leagueGamePath } from "@shared/utils/gamePath";
import { appLog } from "@shared/utils/logger";
import { useNavigate, useParams } from "react-router";

import type { LeagueGameLocationState } from "@storage/types";

import ManagedTeam from "./ManagedTeam";
import NextGame from "./NextGame";
import SeasonName from "./SeasonName";
import SkipAhead from "./SkipAhead";
import {
  GameDayRow,
  ScheduleLink,
  SeasonMeta,
  SeasonProgress,
  SimulateButton,
  SimulateError,
  SimulateHint,
  SimulateSection,
  StandingsHeading,
} from "./styles";

// ---------------------------------------------------------------------------
// Inner component — requires SeasonContextProvider + RxDatabaseProvider
// ---------------------------------------------------------------------------

const SeasonHomePageInner: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const [back] = React.useState(leagueWayBack);
  const { seasonId } = useParams<{ seasonId: string }>();
  const { season, seasonTeams, loading } = useSeasonContext();
  const series = usePlayoffs(season);

  const [simulating, setSimulating] = React.useState(false);
  const [simError, setSimError] = React.useState<string | null>(null);
  const [hasAdvanced, setHasAdvanced] = React.useState(false);
  const [launchingGame, setLaunchingGame] = React.useState(false);
  const [skippingAhead, setSkippingAhead] = React.useState(false);
  // While days fly by, the next game changes with each of them.
  const [playingAhead, setPlayingAhead] = React.useState(false);
  const nextGameRef = React.useRef<HTMLElement>(null);
  const simulateHintId = React.useId();

  // Find the user's season team if one is configured.
  const userSeasonTeamId = React.useMemo(() => {
    if (!season?.userCustomTeamId) return null;
    return seasonTeams.find((t) => t.customTeamId === season.userCustomTeamId)?.id ?? null;
  }, [season, seasonTeams]);

  const gamesQuery = React.useMemo(() => ({ selector: { seasonId: seasonId ?? "" } }), [seasonId]);
  const {
    records: games,
    loading: gamesLoading,
    error: gamesError,
  } = useStoredRecords<SeasonGameRecord>("seasonGames", gamesQuery);
  const completedGames = React.useMemo(
    () => games.filter(({ status }) => status === "completed"),
    [games],
  );
  const nextGame = React.useMemo(
    () => (userSeasonTeamId ? nextGameOf(games, userSeasonTeamId) : null),
    [games, userSeasonTeamId],
  );
  const nextGameId = nextGame?.id ?? null;
  // An import that was cut short can leave a season without its games. Those aren't played.
  const hasOwnGames =
    nextGame !== null ||
    completedGames.some(({ homeSeasonTeamId, awaySeasonTeamId }) =>
      [homeSeasonTeamId, awaySeasonTeamId].includes(userSeasonTeamId ?? ""),
    );
  // The schedule opens a day at a time too, because each game decides which pitchers are rested.
  const isNextGameReady = nextGame !== null && nextGame.gameDay === season?.currentGameDay;

  const handleSimulateDay = React.useCallback(async () => {
    if (!seasonId) return;
    // Before anything is awaited, so that a second click can't play another day.
    setSimulating(true);
    setHasAdvanced(true);
    if (!(await mayReplayLeftGames({ seasonId, userSeasonTeamId }))) {
      setSimulating(false);
      return;
    }
    setSimError(null);
    try {
      if (userSeasonTeamId) {
        const { gamesSimulated, seasonComplete } = await advanceSeason({
          seasonId,
          userSeasonTeamId,
        });
        // Otherwise nothing would change, and the button would seem dead.
        if (isNextGameReady) nextGameRef.current?.focus();
        else if (gamesSimulated === 0 && !seasonComplete) {
          setSimError("Some games could not be played. Please try again.");
        }
      } else {
        await simulateNextDay(seasonId);
      }
    } catch (err: unknown) {
      const msg = problemText(err, "Unable to simulate games. Please try again.");
      appLog.error("[SeasonHomePage] simulate error:", err);
      setSimError(msg);
    } finally {
      setSimulating(false);
    }
  }, [seasonId, userSeasonTeamId, isNextGameReady]);

  const handleSkipAheadBusy = React.useCallback((busy: boolean) => {
    setSkippingAhead(busy);
    if (!busy) setPlayingAhead(false);
  }, []);

  const handleSkipAheadStart = React.useCallback(() => {
    setPlayingAhead(true);
    setHasAdvanced(true);
    setSimError(null);
  }, []);

  const nextGameKept = nextGameId === null ? null : keptLeagueGame(nextGameId);

  const handlePlayNextGame = (choice: "manage" | "watch") => {
    if (!nextGameId) return;
    const state: LeagueGameLocationState = { choice };
    navigate(leagueGamePath(nextGameId), { state });
  };

  const handleAutoSimNextGame = React.useCallback(async () => {
    if (!nextGameId || !seasonId || launchingGame) return;
    setLaunchingGame(true);
    setHasAdvanced(true);
    if (!(await mayReplayLeftGames({ seasonId, userSeasonTeamId, ownGameId: nextGameId }))) {
      setLaunchingGame(false);
      return;
    }
    setSimError(null);
    try {
      const simResult = await simulateGame(seasonId, nextGameId);
      const problem = simulationProblem(simResult);
      if (problem) {
        setSimError(problem);
        return;
      }
      if (userSeasonTeamId) {
        await advanceSeason({ seasonId, userSeasonTeamId });
      }
      // After the team's last game the pressed button is gone.
      if (document.activeElement === document.body) nextGameRef.current?.focus();
    } catch (err: unknown) {
      const msg = problemText(err, "Unable to auto-simulate game. Please try again.");
      appLog.error("[SeasonHomePage] auto-sim game error:", err);
      setSimError(msg);
    } finally {
      setLaunchingGame(false);
    }
  }, [launchingGame, nextGameId, seasonId, userSeasonTeamId]);

  // The season's look back takes the place of the buttons that ended it.
  const status = season?.status;
  const [wasActive, setWasActive] = React.useState(false);
  if (status === "active" && !wasActive) setWasActive(true);

  const logos = useSeasonLogos(seasonTeams);

  if (loading || gamesLoading) {
    return (
      <PageContainer data-testid="season-home">
        <PageHeader>
          <BackBtn type="button" onClick={() => navigate(back.to)} aria-label={back.label}>
            {back.text}
          </BackBtn>
        </PageHeader>
        <EmptyState title="Loading…" body="Loading season data." />
      </PageContainer>
    );
  }

  if (!season) {
    return (
      <PageContainer data-testid="season-home">
        <PageHeader>
          <BackBtn type="button" onClick={() => navigate(back.to)} aria-label={back.label}>
            {back.text}
          </BackBtn>
        </PageHeader>
        <EmptyState title="Season not found" body="This season does not exist." />
      </PageContainer>
    );
  }

  const hasPlayoffsBegun = series.length > 0;
  const isBusy = simulating || launchingGame || skippingAhead;
  // After the last game of the player's team, only this button is left to say it.
  const isAdvancing = simulating || (launchingGame && nextGame === null);
  let simulateHint = "Simulate every game of the day.";
  if (isNextGameReady) {
    simulateHint = "Simulate other games up to your team's game, which is ready to play.";
  } else if (nextGame) simulateHint = "Simulate other games until your team plays next.";
  else if (userSeasonTeamId) simulateHint = "Simulate the games that are left for other teams.";
  const { day, totalDays, playoffs } = seasonProgressOf(season);

  // Four tables would push the button of every day off the screen, and even one hides the
  // player's next game on a phone.
  const isPlayFirst =
    divisionsOf(season).length > 0 ||
    (userSeasonTeamId !== null && season.status === "active" && !hasPlayoffsBegun);
  const standings =
    seasonTeams.length > 0 ? (
      <>
        {hasPlayoffsBegun && <StandingsHeading>Regular season</StandingsHeading>}
        <SeasonStandings
          season={season}
          seasonTeams={seasonTeams}
          games={completedGames}
          hasPlayoffsBegun={hasPlayoffsBegun}
        />
      </>
    ) : (
      <EmptyState
        title="No games played yet"
        body="Standings will appear as games are completed."
      />
    );

  return (
    <PageContainer data-testid="season-home">
      <PageHeader>
        <BackBtn type="button" onClick={() => navigate(back.to)} aria-label={back.label}>
          {back.text}
        </BackBtn>
        <ScheduleLink to={`/leagues/${seasonId}/schedule`} data-testid="season-nav-schedule">
          <Icon name="calendar" size={19} /> Schedule
        </ScheduleLink>
      </PageHeader>

      <SeasonName season={season} />

      {season.status === "complete" ? (
        <>
          <SeasonRecap season={season} backLabel="Season" takesFocus={wasActive}>
            <NextSteps>
              <NextSeasonButton season={season} />
            </NextSteps>
          </SeasonRecap>
          <LeagueChampions season={season} />
        </>
      ) : (
        <>
          <ManagedTeam
            season={season}
            seasonTeams={seasonTeams}
            userSeasonTeamId={userSeasonTeamId}
            logos={logos}
            disabled={isBusy}
          />

          {season.status === "abandoned" ? (
            <AbandonedSeason season={season}>
              <NextSteps>
                <NextSeasonButton season={season} />
                <StepLink to="/leagues/new">Start a new league</StepLink>
              </NextSteps>
            </AbandonedSeason>
          ) : (
            <SeasonMeta>
              <GameDayRow>{playoffs ?? `Day ${day} / ${totalDays}`}</GameDayRow>
              <SeasonProgress
                value={day}
                max={totalDays}
                aria-label={`Season progress: day ${day} of ${totalDays}`}
              />
            </SeasonMeta>
          )}

          {hasPlayoffsBegun && (
            <Playoffs
              season={season}
              seasonTeams={seasonTeams}
              series={series}
              takesFocus={hasAdvanced}
            />
          )}

          {!isPlayFirst && standings}
        </>
      )}

      {season.status === "active" && !hasPlayoffsBegun && (
        <SimulateSection>
          {gamesError !== null && (
            <SimulateError>
              The games of this season could not be read. Reload the page.
            </SimulateError>
          )}
          {hasOwnGames && !playingAhead && (
            <NextGame
              ref={nextGameRef}
              game={nextGame}
              seasonTeams={seasonTeams}
              logos={logos}
              kept={nextGameKept}
              playoffs={hasPlayoffs(season) ? playoffsWord(season) : null}
              isReady={isNextGameReady}
              isAutoSimulating={launchingGame}
              disabled={isBusy}
              onPlay={handlePlayNextGame}
              onAutoSimulate={() => void handleAutoSimNextGame()}
            />
          )}
          <SimulateButton
            type="button"
            $quiet={isNextGameReady}
            onClick={handleSimulateDay}
            disabled={isBusy}
            aria-describedby={simulateHintId}
            data-testid="simulate-day-button"
          >
            {!isAdvancing && <Icon name="play" />}{" "}
            {isAdvancing
              ? "Simulating…"
              : userSeasonTeamId
                ? "Advance Season"
                : "Simulate Next Day"}
          </SimulateButton>
          <SimulateHint id={simulateHintId}>{simulateHint}</SimulateHint>
          <SkipAhead
            seasonId={season.id}
            managesTeam={userSeasonTeamId !== null}
            stopsBefore={hasPlayoffs(season) ? playoffsWord(season) : null}
            daysLeft={totalDays - season.currentGameDay}
            disabled={simulating || launchingGame}
            onBusy={handleSkipAheadBusy}
            onStart={handleSkipAheadStart}
          />
          {simError !== null && <SimulateError>{simError}</SimulateError>}
        </SimulateSection>
      )}

      {isPlayFirst && season.status !== "complete" && standings}
    </PageContainer>
  );
};

// ---------------------------------------------------------------------------
// Route wrapper — provides DB + RxDatabaseProvider via SeasonContextProvider
// ---------------------------------------------------------------------------

const SeasonHomePage: React.FunctionComponent = () => {
  return (
    <SeasonContextProvider>
      <SeasonHomePageInner />
    </SeasonContextProvider>
  );
};

export default SeasonHomePage;
