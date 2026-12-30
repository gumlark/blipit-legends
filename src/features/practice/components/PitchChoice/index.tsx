import * as React from "react";

import type { PitchKind } from "@blipit/engine";
import Icon from "@shared/components/Icon";

import { FAMILIES, familiesOf, type Family } from "../../utils/pitches";
import { Choice, Told, Tool } from "../BattingStage/styles";
import { Later, Options } from "./styles";

interface Props {
  kinds: readonly PitchKind[];
  value: Family;
  /** The pitch on its way was chosen before. */
  isLater: boolean;
  onChange: (family: Family) => void;
}

/** One small button for which pitches come, which opens the others. */
const PitchChoice: React.FunctionComponent<Props> = ({ kinds, value, isLater, onChange }) => {
  const [isOpen, setOpen] = React.useState(false);
  /** The choice that was pressed is gone, so the keyboard goes back to where it opened. */
  const [wasOpen, setWasOpen] = React.useState(false);
  const families = familiesOf(kinds);
  const family = families.includes(value) ? value : "mix";
  const { label } = FAMILIES.find((each) => each.value === family)!;
  const words = `Pitches: ${label.toLowerCase()}`;
  const told = (
    <Told>
      {words}
      {isLater && " from the next one"}
    </Told>
  );
  if (!isOpen)
    return (
      <>
        {told}
        <Tool
          type="button"
          data-tool
          autoFocus={wasOpen}
          aria-expanded={false}
          onClick={() => setOpen(true)}
        >
          <span>
            {words}
            {isLater && <Later>from the next one</Later>}
          </span>
          <Icon name="edit" size={14} />
        </Tool>
      </>
    );
  return (
    <>
      {told}
      <Options data-tool role="group" aria-label="Which pitches come">
        {FAMILIES.filter((each) => families.includes(each.value)).map((each) => (
          <Choice
            key={each.value}
            type="button"
            autoFocus={each.value === family}
            aria-pressed={each.value === family}
            onClick={() => {
              onChange(each.value);
              setOpen(false);
              setWasOpen(true);
            }}
          >
            {each.label}
          </Choice>
        ))}
      </Options>
    </>
  );
};

export default PitchChoice;
