import * as React from "react";

import LineScore from "@feat/gameplay/components/LineScore";
import PlayByPlay from "@feat/gameplay/components/PlayByPlay";
import PlayerStatsPanel from "@feat/gameplay/components/PlayerStatsPanel";
import TeamTabBar from "@feat/gameplay/components/TeamTabBar";
import UmpireCrew from "@feat/gameplay/components/UmpireCrew";
import { useGameContext } from "@feat/gameplay/context/index";

/**
 * The stats and the play-by-play, always open. They show the team at bat, and a team that was
 * picked by hand until the half-inning is over. All of it waits for the play on screen.
 */
const GameDetails: React.FunctionComponent<{ withScore: boolean }> = ({ withScore }) => {
  const { atBat, inning, gameInstanceId, gameOver, teams, teamLabels } = useGameContext();
  const half = `${gameInstanceId}:${inning}:${atBat}`;
  const [picked, setPicked] = React.useState<{ team: 0 | 1; half: string } | null>(null);
  const activeTeam = picked?.half === half ? picked.team : atBat;

  return (
    <section aria-label="Stats and play-by-play" data-testid="game-details">
      {withScore && <LineScore tableOnly />}
      <TeamTabBar
        teams={teams}
        teamLabels={teamLabels}
        activeTeam={activeTeam}
        batting={gameOver ? null : atBat}
        onSelect={(team) => setPicked({ team, half })}
      />
      <PlayerStatsPanel activeTeam={activeTeam} />
      <PlayByPlay />
      <UmpireCrew />
    </section>
  );
};

export default GameDetails;
