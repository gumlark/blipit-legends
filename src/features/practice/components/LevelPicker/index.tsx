import * as React from "react";

import { FieldLabel, Select } from "@feat/exhibition/styles";

import type { BattingSettings } from "../../hooks/usePracticeSettings";
import { LEVEL_OPTIONS } from "../../utils/words";
import { Field } from "../fields";

interface Props {
  settings: BattingSettings;
  update: (patch: Partial<BattingSettings>) => void;
  /** What belongs right below the level. */
  children?: React.ReactNode;
}

/** How fast the pitches come, and whether good hits make them faster. */
const LevelPicker: React.FunctionComponent<Props> = ({
  settings: { level, climbs },
  update,
  children,
}) => {
  const id = React.useId();
  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${id}-level`}>Level</FieldLabel>
        <Select
          id={`${id}-level`}
          data-testid="practice-level"
          value={level}
          onChange={({ target }) => update({ level: Number(target.value) })}
        >
          {LEVEL_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      {children}
      <Field>
        <FieldLabel htmlFor={`${id}-climbs`}>When you hit well</FieldLabel>
        <Select
          id={`${id}-climbs`}
          data-testid="practice-climbs"
          value={climbs ? "climb" : "stay"}
          onChange={({ target }) => update({ climbs: target.value === "climb" })}
        >
          <option value="climb">Go up a level</option>
          <option value="stay">Stay at this level</option>
        </Select>
      </Field>
    </>
  );
};

export default LevelPicker;
