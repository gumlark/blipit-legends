import * as React from "react";

import { Choice, Choices, Effect, Name } from "@feat/gameplay/components/StrategyPicker/styles";

export interface DescribedChoice<T extends string> {
  value: T;
  name: string;
  /** What it does, for somebody who is new to baseball. */
  effect: string;
}

type Props<T extends string> = {
  label: string;
  choices: readonly DescribedChoice<T>[];
  onChoose: (value: T) => void;
};

/** Signs for the batter, each with its meaning on the button. */
const DescribedChoices = <T extends string>({ label, choices, onChoose }: Props<T>) => (
  <Choices role="group" aria-label={label}>
    {choices.map(({ value, name, effect }) => (
      <Choice key={value} type="button" $chosen={false} onClick={() => onChoose(value)}>
        <span>
          <Name>{name}</Name>
          <Effect>{effect}</Effect>
        </span>
      </Choice>
    ))}
  </Choices>
);

export default DescribedChoices;
