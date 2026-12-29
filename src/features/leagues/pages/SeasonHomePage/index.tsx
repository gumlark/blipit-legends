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
import { useConfirmation } from "@shared/components/ConfirmWindow/useConfirmation";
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

  const { ask, confirmation } = useConfirmation();
  const pending = React.useRef<AbortController | null>(null);
  /** What new results call off: the player's own game, or an open question. */
  const answerTo = React.useRef<AbortController | null>(null);
  const wasCalledOff = React.useRef(false);
  const [checking, setChecking] = React.useState<"day" | "game" | null>(null);
  const busy = simulating || launchingGame || skippingAhead;
  // Which games are played depends on the player's team.
  React.useLayoutEffect(
    () => () => pending.current?.abort(),
    [seasonId, season?.status, userSeasonTeamId],
  );
  React.useLayoutEffect(
    () => () => answerTo.current?.abort(),
    [season?.currentGameDay, nextGameId],
  );
  // The button that asked may be gone along with the question.
  React.useEffect(() => {
    if (checking !== null || !wasCalledOff.current) return;
    wasCalledOff.current = false;
    if (document.activeElement === document.body) nextGameRef.current?.focus();
  }, [checking]);

  // Keep the pressed button focusable until the player has answered.
  const simulate = async (ownGameId?: string) => {
    if (!seasonId || busy || pending.current) return;
    const check = new AbortController();
    pending.current = check;
    // A day is still a day when the last results come in while the games are looked up.
    answerTo.current = ownGameId ? check : null;
    setChecking(ownGameId ? "game" : "day");
    try {
      const allowed = await mayReplayLeftGames({ seasonId, userSeasonTeamId, ownGameId }, (q) => {
        answerTo.current = check;
        return ask(q, check.signal);
      });
      wasCalledOff.current = check.signal.aborted;
      if (!allowed || check.signal.aborted) return;
      answerTo.current = null;

      setChecking(null);
      setHasAdvanced(true);
      setSimError(null);
      if (ownGameId) {
        setLaunchingGame(true);
        const problem = simulationProblem(await simulateGame(seasonId, ownGameId));
        if (problem) {
          setSimError(problem);
          return;
        }
      } else setSimulating(true);
      if (userSeasonTeamId) {
        const { gamesSimulated, seasonComplete } = await advanceSeason({
          seasonId,
          userSeasonTeamId,
        });
        if (ownGameId) {
          // After the team's last game the pressed button is gone.
          if (document.activeElement === document.body) nextGameRef.current?.focus();
        } else if (isNextGameReady) {
          // Otherwise nothing would change, and the button would seem dead.
          nextGameRef.current?.focus();
        } else if (gamesSimulated === 0 && !seasonComplete) {
          setSimError("Some games could not be played. Please try again.");
        }
      } else await simulateNextDay(seasonId);
    } catch (err: unknown) {
      const fallback = ownGameId
        ? "Unable to auto-simulate game. Please try again."
        : "Unable to simulate games. Please try again.";
      appLog.error("[SeasonHomePage] simulate error:", err);
      setSimError(problemText(err, fallback));
    } finally {
      pending.current = null;
      answerTo.current = null;
      setChecking(null);
      setSimulating(false);
      setLaunchingGame(false);
    }
  };

  const handleSkipAheadBusy = React.useCallback((isSkipping: boolean) => {
    setSkippingAhead(isSkipping);
    if (!isSkipping) setPlayingAhead(false);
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
      {confirmation}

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
            disabled={busy || checking !== null}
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
              disabled={busy || checking !== null}
              isAsking={checking === "game"}
              onPlay={handlePlayNextGame}
              onAutoSimulate={() => {
                if (nextGameId) void simulate(nextGameId);
              }}
            />
          )}
          <SimulateButton
            type="button"
            $quiet={isNextGameReady}
            onClick={() => void simulate()}
            disabled={busy || checking === "game"}
            aria-disabled={checking === "day" || undefined}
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
            disabled={simulating || launchingGame || checking !== null}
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
