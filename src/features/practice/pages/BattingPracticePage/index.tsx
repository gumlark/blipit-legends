import * as React from "react";

import LoadingPicture from "@blipit/broadcast/components/LoadingPicture";
import { broadcastSupport } from "@blipit/broadcast/support";
import { validateCustomTeamForGame } from "@feat/customTeams/adapters/customTeamAdapter";
import { BackBtn, PageHeader, PageTitle } from "@feat/exhibition/pages/ExhibitionSetupPage/styles";
import { PlayBallButton, TeamValidationError } from "@feat/exhibition/styles";
import { GamePlaceProvider } from "@feat/gameplay/context/gamePlace";
import CouldNotRead from "@shared/components/CouldNotRead";
import EmptyState from "@shared/components/EmptyState";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import PageFooter from "@shared/components/SiteFooter";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { useNavigate } from "react-router";

import BattingStage from "../../components/BattingStage";
import ComingSoon from "../../components/ComingSoon";
import PlayerPicker from "../../components/PlayerPicker";
import { usePractice } from "../../hooks/usePractice";
import { useBattingSettings } from "../../hooks/usePracticeSettings";
import type { Matchup } from "../../utils/matchup";
import { battersOf, matchupFrom, picksOf, pitchersOf } from "../../utils/picks";
import { Pair, PlayPage, Waiting } from "./styles";

/** A morning practice: hardly anybody is in the stands. */
const PLACE = { leadsTo: "home", attendance: { seed: 27, share: 0.03 } } as const;

const Practice: React.FunctionComponent<{ matchup: Matchup; onLeave: () => void }> = ({
  matchup,
  onLeave,
}) => {
  const { loaded, looks } = usePractice(matchup);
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
      <BattingStage game={loaded.game} looks={looks} identity={matchup.team.id} onLeave={onLeave} />
    </GamePlaceProvider>
  );
};

const BattingPracticePage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const { teams: saved, loading, failed } = useCustomTeams();
  const [settings, update] = useBattingSettings();
  const [playing, setPlaying] = React.useState<Matchup | null>(null);
  const [problem] = React.useState(broadcastSupport);
  const teams = React.useMemo(
    () => saved.filter((team) => validateCustomTeamForGame(team) === null),
    [saved],
  );
  const matchup = matchupFrom(teams, settings.picked);

  if (playing)
    return (
      <PlayPage data-practice-page>
        <Practice matchup={playing} onLeave={() => setPlaying(null)} />
        <PageFooter />
      </PlayPage>
    );

  const pick = (patch: Partial<ReturnType<typeof picksOf>>) => {
    if (matchup) update({ picked: { ...picksOf(matchup), ...patch } });
  };

  return (
    <PageContainer data-testid="batting-practice-page">
      <PageHeader>
        <BackBtn type="button" onClick={() => navigate("/")} aria-label="Back to Home">
          ← Back to Home
        </BackBtn>
      </PageHeader>
      <PageTitle>
        <Icon name="ball" /> Batting practice
      </PageTitle>
      <p>
        Choose your team, who bats and who pitches. Your own players are in the field. The pitches
        start slow and speed up as you hit more of them. Nothing here counts in anybody&apos;s
        stats.
      </p>
      {failed && teams.length === 0 && <CouldNotRead what="Your teams" />}
      {!failed && !loading && !matchup && (
        <EmptyState
          panel
          icon={<Icon name="teams" size={40} />}
          title="No team is ready to play"
          body="Practice needs a team with batters and a pitcher."
          actionLabel="Manage teams"
          onAction={() => navigate("/teams")}
        />
      )}
      {matchup && (
        <>
          <Pair>
            <PlayerPicker
              role="Batter"
              teamLabel="Your team"
              teams={teams}
              team={matchup.team}
              players={battersOf(matchup.team)}
              playerId={matchup.batterId}
              onTeam={(teamId) =>
                pick({ teamId, batterId: "", pitcherTeamId: teamId, pitcherId: "" })
              }
              onPlayer={(batterId) => pick({ batterId })}
            />
            <PlayerPicker
              role="Pitcher"
              teamLabel="Pitcher comes from"
              teams={[matchup.team, ...teams.filter(({ id }) => id !== matchup.team.id)]}
              team={matchup.pitcherTeam}
              players={pitchersOf(matchup.pitcherTeam)}
              playerId={matchup.pitcherId}
              onTeam={(pitcherTeamId) => pick({ pitcherTeamId, pitcherId: "" })}
              onPlayer={(pitcherId) => pick({ pitcherId })}
            />
          </Pair>
          {problem && (
            <TeamValidationError role="alert">
              <Icon name="warning" /> Practice needs the 3D picture. {problem}
            </TeamValidationError>
          )}
          <PlayBallButton
            type="button"
            disabled={problem !== null}
            onClick={() => setPlaying(matchup)}
            data-testid="start-practice"
          >
            Start batting
          </PlayBallButton>
          <ComingSoon />
        </>
      )}
    </PageContainer>
  );
};

export default BattingPracticePage;
