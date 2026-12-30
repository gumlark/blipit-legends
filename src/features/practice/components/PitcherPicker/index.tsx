import * as React from "react";

import { FieldLabel, Select } from "@feat/exhibition/styles";

import type { TeamWithRoster } from "@storage/types";

import type { Throws } from "../../hooks/usePracticeSettings";
import { handOf, handOptions } from "../../utils/picks";
import { Field } from "../fields";

interface Props {
  team: TeamWithRoster;
  value: Throws;
  onChange: (throws: Throws) => void;
}

/** With which hand the pitchers throw, who are the team's own. */
const PitcherPicker: React.FunctionComponent<Props> = ({ team, value, onChange }) => {
  const id = React.useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Pitcher throws</FieldLabel>
      <Select
        id={id}
        data-testid="practice-throws"
        value={handOf(team, value)}
        onChange={({ target }) => onChange(target.value as Throws)}
      >
        {handOptions(team).map((hand) => (
          <option key={hand.value} value={hand.value} disabled={hand.disabled}>
            {hand.label}
          </option>
        ))}
      </Select>
    </Field>
  );
};

export default PitcherPicker;
