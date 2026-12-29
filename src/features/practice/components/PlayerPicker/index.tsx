import * as React from "react";

import { customTeamToDisplayName } from "@feat/customTeams/adapters/customTeamAdapter";
import { Club } from "@feat/exhibition/components/CustomTeamMatchup/styles";
import { FieldLabel, Select } from "@feat/exhibition/styles";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import { teamColorsOf } from "@shared/utils/teamColors";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import { Field } from "../fields";

interface Props {
  teams: readonly TeamWithRoster[];
  team: TeamWithRoster;
  players: readonly TeamPlayer[];
  playerId: string;
  onTeam: (id: string) => void;
  onPlayer: (id: string) => void;
}

const SIDES = { R: "right", L: "left", S: "both sides" } as const;

/** The team, and who of it goes to bat. */
const PlayerPicker: React.FunctionComponent<Props> = (props) => {
  const { teams, team, players, playerId, onTeam, onPlayer } = props;
  const id = React.useId();
  return (
    <Club $stripe={teamColorsOf(team).primary}>
      <TeamLogo team={team} size={64} />
      <Field>
        <FieldLabel htmlFor={`${id}-team`}>Team</FieldLabel>
        <Select
          id={`${id}-team`}
          data-testid="practice-team"
          value={team.id}
          onChange={(event) => onTeam(event.target.value)}
        >
          {teams.map((each) => (
            <option key={each.id} value={each.id}>
              {customTeamToDisplayName(each)}
            </option>
          ))}
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-player`}>Batter</FieldLabel>
        <Select
          id={`${id}-player`}
          data-testid="practice-batter"
          value={playerId}
          onChange={(event) => onPlayer(event.target.value)}
        >
          {players.map(({ id: each, name, position, handedness }) => (
            <option key={each} value={each}>
              {name}, {position}, bats {SIDES[handedness]}
            </option>
          ))}
        </Select>
      </Field>
    </Club>
  );
};

export default PlayerPicker;
