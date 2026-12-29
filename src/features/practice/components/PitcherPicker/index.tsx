import * as React from "react";

import { FieldLabel, Select } from "@feat/exhibition/styles";

import type { TeamWithRoster } from "@storage/types";

import type { Throws } from "../../hooks/usePracticeSettings";
import { Field } from "../fields";

const HANDS: readonly { value: Throws; label: string }[] = [
  { value: "mix", label: "Righties and lefties" },
  { value: "R", label: "Righties" },
  { value: "L", label: "Lefties" },
];

interface Props {
  team: TeamWithRoster;
  value: Throws;
  onChange: (throws: Throws) => void;
}

/** Which of the team's own pitchers throw. */
const PitcherPicker: React.FunctionComponent<Props> = ({ team, value, onChange }) => {
  const id = React.useId();
  const has = (hand: Throws) =>
    hand === "mix" || team.roster.pitchers.some(({ handedness }) => handedness === hand);
  return (
    <Field>
      <FieldLabel htmlFor={id}>Pitchers</FieldLabel>
      <Select
        id={id}
        data-testid="practice-throws"
        value={has(value) ? value : "mix"}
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
