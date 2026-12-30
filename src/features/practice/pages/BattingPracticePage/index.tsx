import * as React from "react";

import LoadingPicture from "@blipit/broadcast/components/LoadingPicture";
import { allowPicture, comeBack, comebackShown } from "@blipit/broadcast/hooks/pageDeaths";
import { broadcastSupport } from "@blipit/broadcast/support";
import { validateCustomTeamForGame } from "@feat/customTeams/adapters/customTeamAdapter";
import { BackBtn, PageTitle } from "@feat/exhibition/pages/ExhibitionSetupPage/styles";
import { PlayBallButton, TeamValidationError } from "@feat/exhibition/styles";
import { GamePlaceProvider } from "@feat/gameplay/context/gamePlace";
import CouldNotRead from "@shared/components/CouldNotRead";
import EmptyState from "@shared/components/EmptyState";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import PageFooter from "@shared/components/SiteFooter";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { holdMenuMusic } from "@shared/utils/menuMusic";
import { useNavigate } from "react-router";

import BatterList from "../../components/BatterList";
import BatterStage from "../../components/BatterStage";
import BattingStage from "../../components/BattingStage";
import LevelPicker from "../../components/LevelPicker";
import PitcherPicker from "../../components/PitcherPicker";
import TeamPicker from "../../components/TeamPicker";
import { usePractice } from "../../hooks/usePractice";
import { useBattingSettings } from "../../hooks/usePracticeSettings";
import { battersOf, canPractice, type Hitter, hitterFrom } from "../../utils/picks";
import { type Progress, progressOf } from "../../utils/progress";
import { Head, InReach, Levels, PlayPage, Setup, Sides, StartOver, Waiting } from "./styles";

/** A morning practice: hardly anybody is in the stands. */
const PLACE = { leadsTo: "home", attendance: { seed: 27, share: 0.03 } } as const;

interface Round {
  hitter: Hitter;
  /** What to go on with. */
  progress: Progress | null;
}

const Practice: React.FunctionComponent<Round & { onLeave: () => void }> = ({
  hitter,
  progress,
  onLeave,
}) => {
  const { loaded, looks } = usePractice(hitter);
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
  const [problem] = React.useState(broadcastSupport);
  // How to go on if the last page died under its picture. The next one is lighter already.
  const [comeback, setComeback] = React.useState(comeBack);
  const teams = React.useMemo(
    () => saved.filter((team) => validateCustomTeamForGame(team) === null && canPractice(team)),
    [saved],
  );
  const hitter = hitterFrom(teams, settings.picked);

  const progress = hitter && progressOf(hitter);

  const team = hitter?.team;
  const batters = React.useMemo(() => (team ? battersOf(team) : []), [team]);
  const batter = batters.find(({ id }) => id === hitter?.batterId)!;

  const choose = (batterId: string) => update({ picked: { teamId: team?.id, batterId } });

  // The menu's music plays while choosing, and stops for the bat and the ball.
  const isPlaying = playing !== null;
  React.useEffect(() => {
    if (!isPlaying) return;
    holdMenuMusic(true);
    return () => holdMenuMusic(false);
  }, [isPlaying]);

  const start = (round: Round) => {
    if (comeback) comebackShown();
    allowPicture();
    setComeback(null);
    setPlaying(round);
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
        <BackBtn type="button" onClick={() => navigate("/practice")} aria-label="Back to Practice">
          ← <span>Back to Practice</span>
        </BackBtn>
        <PageTitle>
          <Icon name="ball" /> Batting practice
        </PageTitle>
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
        <>
          <Setup>
            <BatterStage team={hitter.team} batters={batters} batter={batter} onChoose={choose} />
            <Sides>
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
            </Sides>
            <BatterList batters={batters} chosen={batter.id} onChoose={choose} />
            <Levels>
              <LevelPicker settings={settings} update={update} />
            </Levels>
            <p>Your team&apos;s own pitchers throw. Nothing here counts in anybody&apos;s stats.</p>
          </Setup>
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
                onClick={() => start({ hitter, progress: null })}
              >
                Start over
              </StartOver>
            )}
            <PlayBallButton
              type="button"
              disabled={problem !== null}
              onClick={() => start({ hitter, progress })}
              data-testid="start-practice"
            >
              {progress
                ? `Go on: contact ${progress.tally.touched} of ${progress.tally.swings}`
                : "Start batting"}
            </PlayBallButton>
          </InReach>
        </>
      )}
    </PageContainer>
  );
};

export default BattingPracticePage;
