import * as React from "react";

import { customTeamToDisplayName } from "@feat/customTeams/adapters/customTeamAdapter";
import { Club } from "@feat/exhibition/components/CustomTeamMatchup/styles";
import { FieldLabel, Select } from "@feat/exhibition/styles";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import { teamColorsOf } from "@shared/utils/teamColors";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

interface Props {
  /** What this player does, such as "Batter". */
  role: "Batter" | "Pitcher";
  /** What the choice of a team means here. */
  teamLabel: string;
  teams: readonly TeamWithRoster[];
  team: TeamWithRoster;
  players: readonly TeamPlayer[];
  playerId: string;
  onTeam: (id: string) => void;
  onPlayer: (id: string) => void;
}

const SIDES = { R: "right", L: "left", S: "both sides" } as const;
const describe = (role: Props["role"], { name, position, handedness }: TeamPlayer): string => {
  if (role === "Pitcher") return `${name}, throws ${SIDES[handedness]}`;
  return `${name}, ${position}, bats ${SIDES[handedness]}`;
};

const PlayerPicker: React.FunctionComponent<Props> = (props) => {
  const { role, teamLabel, teams, team, players, playerId, onTeam, onPlayer } = props;
  const id = React.useId();
  const word = role.toLowerCase();
  return (
    <Club $stripe={teamColorsOf(team).primary}>
      <FieldLabel htmlFor={`${id}-team`}>{teamLabel}</FieldLabel>
      <TeamLogo team={team} size={64} />
      <Select
        id={`${id}-team`}
        data-testid={`practice-${word}-team`}
        value={team.id}
        onChange={(event) => onTeam(event.target.value)}
      >
        {teams.map((each) => (
          <option key={each.id} value={each.id}>
            {customTeamToDisplayName(each)}
          </option>
        ))}
      </Select>
      <FieldLabel htmlFor={`${id}-player`}>{role}</FieldLabel>
      <Select
        id={`${id}-player`}
        data-testid={`practice-${word}`}
        value={playerId}
        onChange={(event) => onPlayer(event.target.value)}
      >
        {players.map((player) => (
          <option key={player.id} value={player.id}>
            {describe(role, player)}
          </option>
        ))}
      </Select>
    </Club>
  );
};

export default PlayerPicker;
