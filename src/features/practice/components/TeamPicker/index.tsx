import * as React from "react";

import { customTeamToDisplayName } from "@feat/customTeams/adapters/customTeamAdapter";
import { FieldLabel, Select } from "@feat/exhibition/styles";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";

import type { TeamWithRoster } from "@storage/types";

import { Field } from "../fields";
import { Row } from "./styles";

interface Props {
  teams: readonly TeamWithRoster[];
  team: TeamWithRoster;
  onTeam: (id: string) => void;
}

const TeamPicker: React.FunctionComponent<Props> = ({ teams, team, onTeam }) => {
  const id = React.useId();
  return (
    <Row>
      <TeamLogo team={team} size={48} />
      <Field>
        <FieldLabel htmlFor={id}>Team</FieldLabel>
        <Select
          id={id}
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
    </Row>
  );
};

export default TeamPicker;
