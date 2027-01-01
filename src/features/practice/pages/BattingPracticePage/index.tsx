import * as React from "react";

import LoadingPicture from "@blipit/broadcast/components/LoadingPicture";
import { allowPicture, comeBack, comebackShown } from "@blipit/broadcast/hooks/pageDeaths";
import { broadcastSupport } from "@blipit/broadcast/support";
import { validateCustomTeamForGame } from "@feat/customTeams/adapters/customTeamAdapter";
import { PlayBallButton, TeamValidationError } from "@feat/exhibition/styles";
import { GamePlaceProvider } from "@feat/gameplay/context/gamePlace";
import CouldNotRead from "@shared/components/CouldNotRead";
import EmptyState from "@shared/components/EmptyState";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import type { ChosenBy } from "@shared/components/PlayerStage";
import PlayerSide from "@shared/components/PlayerStage/PlayerSide";
import { usePlayerReport } from "@shared/components/PlayerStage/usePlayerReport";
import PageFooter from "@shared/components/SiteFooter";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";
import { holdMenuMusic } from "@shared/utils/menuMusic";
import { useNavigate } from "react-router";

import BatterStage from "../../components/BatterStage";
import { batterGroups } from "../../components/BatterStage/batterGroups";
import BattingStage from "../../components/BattingStage";
import LevelPicker from "../../components/LevelPicker";
import PitcherPicker from "../../components/PitcherPicker";
import TeamPicker from "../../components/TeamPicker";
import { usePractice } from "../../hooks/usePractice";
import { useBattingSettings } from "../../hooks/usePracticeSettings";
import { factsOf } from "../../utils/batterFacts";
import { battersOf, canPractice, type Hitter, hitterFrom } from "../../utils/picks";
import { type Progress, progressOf } from "../../utils/progress";
import {
  Back,
  Choices,
  ExperimentalSwing,
  Head,
  InReach,
  PlayPage,
  Ratings,
  Settings,
  Setup,
  StartOver,
  Waiting,
} from "./styles";

/** A morning practice: hardly anybody is in the stands. */
const PLACE = { leadsTo: "home", attendance: { seed: 27, share: 0.03 } } as const;

interface Round {
  hitter: Hitter;
  experimental: boolean;
  /** What to go on with. */
  progress: Progress | null;
}

const Practice: React.FunctionComponent<Round & { onLeave: () => void }> = ({
  hitter,
  experimental,
  progress,
  onLeave,
}) => {
  const { loaded, looks } = usePractice(hitter, experimental);
  if (loaded.phase === "failed")
    return (
      <Waiting role="alert">
        Practice could not start. Check your connection and try again.
        <PlayBallButton type="button" onClick={onLeave}>
          Back
        </PlayBallButton>
      </Waiting>
    );
  if (loaded.phase === "loading" || !looks)
    return (
      <Waiting>
        <LoadingPicture words="Getting the field ready" progress={0} reducedMotion={false} />
      </Waiting>
    );
  return (
    <GamePlaceProvider value={PLACE}>
      <BattingStage
        games={loaded.games}
        looks={looks}
        hitter={hitter}
        progress={progress}
        drill={experimental ? (loaded.experimental ? "active" : "fallback") : undefined}
        onLeave={onLeave}
      />
    </GamePlaceProvider>
  );
};

const BattingPracticePage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const { teams: saved, loading, failed } = useCustomTeams();
  const [settings, update] = useBattingSettings();
  const [playing, setPlaying] = React.useState<Round | null>(null);
  const [experimental, setExperimental] = React.useState(false);
  const description = React.useId();
  const [problem] = React.useState(broadcastSupport);
  // How to go on if the last page died under its picture. The next one is lighter already.
  const [comeback, setComeback] = React.useState(comeBack);
  const teams = React.useMemo(
    () => saved.filter((team) => validateCustomTeamForGame(team) === null && canPractice(team)),
    [saved],
  );
  const hitter = hitterFrom(teams, settings.picked);

  const progress = hitter && !experimental ? progressOf(hitter) : null;

  const team = hitter?.team;
  const batters = React.useMemo(() => (team ? battersOf(team) : []), [team]);
  const batter = batters.find(({ id }) => id === hitter?.batterId)!;

  const isDesktop = useMediaQuery(mq.desktop);
  const report = usePlayerReport("practice");
  const choose = (batterId: string, by: ChosenBy) => {
    report(by);
    update({ picked: { teamId: team?.id, batterId } });
  };

  // The menu's music plays while choosing, and stops for the bat and the ball.
  const isPlaying = playing !== null;
  React.useEffect(() => {
    if (!isPlaying) return;
    holdMenuMusic(true);
    return () => holdMenuMusic(false);
  }, [isPlaying]);

  const start = (hitter: Hitter, progress: Progress | null) => {
    if (comeback) comebackShown();
    allowPicture();
    setComeback(null);
    setPlaying({ hitter, progress, experimental });
    setExperimental(false);
  };

  if (playing)
    return (
      <PlayPage data-practice-page>
        <Practice {...playing} onLeave={() => setPlaying(null)} />
        <PageFooter />
      </PlayPage>
    );

  return (
    <PageContainer data-testid="batting-practice-page">
      <Head>
        <Back type="button" onClick={() => navigate("/practice")} aria-label="Back to Practice">
          <Icon name="back" size={22} />
        </Back>
        <h1>Batting practice</h1>
      </Head>
      {failed && teams.length === 0 && <CouldNotRead what="Your teams" />}
      {!failed && !loading && !hitter && (
        <EmptyState
          panel
          icon={<Icon name="teams" size={40} />}
          title="No team is ready to play"
          body="Practice needs a team with nine batters in the lineup and a pitcher."
          actionLabel="Manage teams"
          onAction={() => navigate("/teams")}
        />
      )}
      {hitter && (
        <Setup>
          <BatterStage team={hitter.team} batters={batters} batter={batter} onChoose={choose} />
          {isDesktop && (
            <PlayerSide
              groups={batterGroups(hitter.team)}
              chosen={batter.id}
              onChoose={(id) => choose(id, "list")}
            />
          )}
          <Settings>
            <Ratings data-testid="practice-ratings">
              {factsOf(batter).ratings.map(([what, value]) => (
                <li key={what}>
                  {what} <strong>{value}</strong>
                </li>
              ))}
            </Ratings>
            <Choices>
              <TeamPicker
                teams={teams}
                team={hitter.team}
                onTeam={(teamId) => update({ picked: { teamId } })}
              />
              <PitcherPicker
                team={hitter.team}
                value={settings.throws}
                onChange={(throws) => update({ throws })}
              />
              <LevelPicker settings={settings} update={update} />
            </Choices>
            <ExperimentalSwing>
              <label>
                <input
                  type="checkbox"
                  aria-describedby={description}
                  checked={experimental}
                  onChange={(event) => setExperimental(event.currentTarget.checked)}
                />
                Experimental swing
              </label>
              <p id={description}>
                Try one recorded physics swing. Aim stays in the middle half of the zone, so pitches
                outside it can get past you. This drill won’t change your practice progress.
              </p>
            </ExperimentalSwing>
            <p>Your team&apos;s own pitchers throw. Nothing here counts in anybody&apos;s stats.</p>
            {problem && (
              <TeamValidationError role="alert">
                <Icon name="warning" /> Practice needs the 3D picture. {problem}
              </TeamValidationError>
            )}
            {comeback && (
              <p role="status">
                {comeback === "lighter"
                  ? "3D stopped last time, so its picture is lighter now."
                  : "3D keeps stopping on this device. You can still try it again."}
              </p>
            )}
            <InReach>
              {progress && (
                <StartOver
                  type="button"
                  disabled={problem !== null}
                  // What there was stays until the first new swing.
                  onClick={() => start(hitter, null)}
                >
                  Start over
                </StartOver>
              )}
              <PlayBallButton
                type="button"
                disabled={problem !== null}
                onClick={() => start(hitter, progress)}
                data-testid="start-practice"
              >
                {experimental
                  ? "Start experimental swing"
                  : progress
                    ? `Go on: contact ${progress.tally.touched} of ${progress.tally.swings}`
                    : "Start batting"}
              </PlayBallButton>
            </InReach>
          </Settings>
        </Setup>
      )}
    </PageContainer>
  );
};

export default BattingPracticePage;
