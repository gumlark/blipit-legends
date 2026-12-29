import * as React from "react";

import { ControlLabel, ControlRow, Pick, Picks } from "./controlStyles";

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
};

/** One of many choices. All of them are in view, on as many lines as they need. */
export const PickRow = <T extends string>({ label, value, options, onChange }: Props<T>) => {
  const id = React.useId();
  return (
    <ControlRow>
      <ControlLabel as="span" id={id}>
        {label}
      </ControlLabel>
      <Picks role="radiogroup" aria-labelledby={id}>
        {options.map((option) => (
          <Pick key={option.value}>
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </Pick>
        ))}
      </Picks>
    </ControlRow>
  );
};
