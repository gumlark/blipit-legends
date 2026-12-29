import * as React from "react";

import { resolveTeamLabel } from "@feat/customTeams/adapters/customTeamAdapter";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";

import { Name, Role, TabBtn, Tabs } from "./styles";

interface Props {
  teams: [string, string];
  /** The names the game knows, for teams that are no longer stored. */
  teamLabels: [string, string];
  activeTeam: 0 | 1;
  /** The team that is batting now, or null when nobody is. */
  batting?: 0 | 1 | null;
  onSelect: (team: 0 | 1) => void;
}

const TeamTabBar: React.FunctionComponent<Props> = ({
  teams,
  teamLabels,
  activeTeam,
  batting = null,
  onSelect,
}) => {
  const { teams: customTeams } = useCustomTeams({ includeHidden: true });
  const logoTeam = (id: string) => customTeams.find((team) => team.id === id);
  // Old saves only have the ID as the name.
  const label = (side: 0 | 1): string =>
    teamLabels[side] === teams[side] || logoTeam(teams[side])
      ? resolveTeamLabel(teams[side], customTeams)
      : teamLabels[side];

  const role = (side: 0 | 1) =>
    batting !== null && (
      <Role $batting={batting === side}>{batting === side ? "At bat" : "In the field"}</Role>
    );

  return (
    <Tabs role="tablist" data-testid="team-tab-bar">
      <TabBtn
        $active={activeTeam === 0}
        type="button"
        role="tab"
        data-testid="team-tab-away"
        aria-selected={activeTeam === 0}
        onClick={() => onSelect(0)}
      >
        <Name>
          ▲ <TeamLogo team={logoTeam(teams[0])} size={20} gap />
          {label(0)}
        </Name>
        {role(0)}
      </TabBtn>
      <TabBtn
        $active={activeTeam === 1}
        type="button"
        role="tab"
        data-testid="team-tab-home"
        aria-selected={activeTeam === 1}
        onClick={() => onSelect(1)}
      >
        <Name>
          ▼ <TeamLogo team={logoTeam(teams[1])} size={20} gap />
          {label(1)}
        </Name>
        {role(1)}
      </TabBtn>
    </Tabs>
  );
};

export default TeamTabBar;
