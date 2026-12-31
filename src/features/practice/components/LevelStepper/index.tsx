import * as React from "react";

import { LEVELS } from "../../utils/ladder";
import { Told } from "../BattingStage/styles";
import { Cell, Column } from "./styles";

interface Props {
  level: number;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  onChange: (level: number) => void;
}

/** The level on screen. A press on it brings a plus and a minus, and play goes on meanwhile. */
const LevelStepper: React.FunctionComponent<Props> = (props) => {
  const { level, isOpen, onOpen, onChange } = props;
  const id = React.useId();
  const to = (next: number) => {
    if (next >= 0 && next < LEVELS) onChange(next);
  };
  const words = `Level ${level + 1} of ${LEVELS}`;
  return (
    <Column>
      <Told>{words}</Told>
      <Cell
        type="button"
        data-testid="practice-change-level"
        aria-label={words}
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        $isOpen={isOpen}
        onClick={() => onOpen(!isOpen)}
      >
        <small>Level</small>
        {level + 1}
      </Cell>
      {isOpen && (
        <Column id={id} role="group" aria-label="Level">
          {/* Not disabled at an end, or the keyboard would lose its place. */}
          <Cell
            type="button"
            aria-label="Harder level"
            aria-disabled={level === LEVELS - 1}
            onClick={() => to(level + 1)}
          >
            +
          </Cell>
          <Cell
            type="button"
            aria-label="Easier level"
            aria-disabled={level === 0}
            onClick={() => to(level - 1)}
          >
            −
          </Cell>
        </Column>
      )}
    </Column>
  );
};

export default LevelStepper;
