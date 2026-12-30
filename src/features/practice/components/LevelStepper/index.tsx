import * as React from "react";

import Icon from "@shared/components/Icon";

import { LEVELS } from "../../utils/ladder";
import { Told } from "../BattingStage/styles";
import { LevelTool, Step, Steps } from "./styles";

interface Props {
  level: number;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  onChange: (level: number) => void;
}

/** The level on screen. A press on it brings a minus and a plus, and play goes on meanwhile. */
const LevelStepper: React.FunctionComponent<Props> = ({ level, isOpen, onOpen, onChange }) => {
  const id = React.useId();
  const to = (next: number) => {
    if (next >= 0 && next < LEVELS) onChange(next);
  };
  const words = `Level ${level + 1} of ${LEVELS}`;
  return (
    <>
      <Told>{words}</Told>
      <LevelTool
        type="button"
        data-testid="practice-change-level"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={() => onOpen(!isOpen)}
      >
        {words}
        <Icon name={isOpen ? "close" : "edit"} size={14} />
      </LevelTool>
      {isOpen && (
        <Steps id={id} role="group" aria-label="Level">
          {/* Not disabled at an end, or the keyboard would lose its place. */}
          <Step
            type="button"
            aria-label="Easier level"
            aria-disabled={level === 0}
            onClick={() => to(level - 1)}
          >
            −
          </Step>
          <Step
            type="button"
            aria-label="Harder level"
            aria-disabled={level === LEVELS - 1}
            onClick={() => to(level + 1)}
          >
            +
          </Step>
        </Steps>
      )}
    </>
  );
};

export default LevelStepper;
