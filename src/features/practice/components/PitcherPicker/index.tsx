import * as React from "react";

import { FieldLabel, Select } from "@feat/exhibition/styles";

import type { TeamWithRoster } from "@storage/types";

import type { Throws } from "../../hooks/usePracticeSettings";
import { handOf } from "../../utils/picks";
import { Field } from "../fields";

const HANDS: readonly { value: Throws; label: string }[] = [
  { value: "R", label: "Right-handed" },
  { value: "L", label: "Left-handed" },
];

interface Props {
  team: TeamWithRoster;
  value: Throws;
  onChange: (throws: Throws) => void;
}

/** With which hand the pitchers throw, who are the team's own. */
const PitcherPicker: React.FunctionComponent<Props> = ({ team, value, onChange }) => {
  const id = React.useId();
  const has = (hand: Throws) => handOf(team, hand) === hand;
  return (
    <Field>
      <FieldLabel htmlFor={id}>Pitcher throws</FieldLabel>
      <Select
        id={id}
        data-testid="practice-throws"
        value={handOf(team, value)}
        onChange={({ target }) => onChange(target.value as Throws)}
      >
        {HANDS.map((hand) => (
          <option key={hand.value} value={hand.value} disabled={!has(hand.value)}>
            {hand.label}
            {has(hand.value) ? "" : " (none on this team)"}
          </option>
        ))}
      </Select>
    </Field>
  );
};

export default PitcherPicker;
