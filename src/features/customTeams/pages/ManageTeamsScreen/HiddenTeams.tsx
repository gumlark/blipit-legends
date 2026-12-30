import * as React from "react";

import { customTeamToDisplayName } from "@feat/customTeams/adapters/customTeamAdapter";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import { teamColorsOf } from "@shared/utils/teamColors";

import type { TeamWithRoster } from "@storage/types";

import { HiddenHeading, HiddenNote } from "./cardStyles";
import {
  ActionBtn,
  ErrorMessage,
  TeamActions,
  TeamInfo,
  TeamList,
  TeamListItemCard,
  TeamName,
} from "./styles";

type Props = {
  teams: TeamWithRoster[];
  /** Why the last attempt to bring a team back failed. */
  problem: { teamId: string; message: string } | null;
  onCareerStats: (id: string) => void;
  onBringBack: (id: string) => void;
};

/** The teams that were hidden, which keep their results and stats, with the way back for each. */
const HiddenTeams: React.FunctionComponent<Props> = ({
  teams,
  problem,
  onCareerStats,
  onBringBack,
}) => (
  <section aria-labelledby="hidden-teams-title" data-testid="hidden-teams">
    <HiddenHeading id="hidden-teams-title">Hidden teams ({teams.length})</HiddenHeading>
    <HiddenNote>
      They keep their players, results and stats, but can’t be picked for a new game or league.
    </HiddenNote>
    <TeamList>
      {teams.map((team) => {
        const name = customTeamToDisplayName(team);
        return (
          <TeamListItemCard
            key={team.id}
            $stripe={teamColorsOf(team).primary}
            data-testid="hidden-team-list-item"
          >
            <TeamLogo team={team} size={48} />
            <TeamInfo>
              <TeamName>{name}</TeamName>
              {problem?.teamId === team.id && (
                <ErrorMessage role="alert">{problem.message}</ErrorMessage>
              )}
            </TeamInfo>
            <TeamActions>
              <ActionBtn
                type="button"
                aria-label={`Career Stats of ${name}`}
                onClick={() => onCareerStats(team.id)}
              >
                Career Stats
              </ActionBtn>
              <ActionBtn
                type="button"
                aria-label={`Bring back ${name}`}
                onClick={() => onBringBack(team.id)}
                data-testid="bring-team-back-button"
              >
                Bring back
              </ActionBtn>
            </TeamActions>
          </TeamListItemCard>
        );
      })}
    </TeamList>
  </section>
);

export default HiddenTeams;
