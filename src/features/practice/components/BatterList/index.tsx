import * as React from "react";

import type { TeamPlayer } from "@storage/types";

import { BATS } from "../../utils/batterFacts";
import { Choice, Choices, Group, Legend } from "./styles";

interface Props {
  batters: readonly TeamPlayer[];
  chosen: string;
  onChoose: (id: string) => void;
}

/** Everybody who can bat, to tap. Upright phones have them in the menu on the name plate. */
const BatterList: React.FunctionComponent<Props> = ({ batters, chosen, onChoose }) => {
  const name = React.useId();
  const list = React.useRef<HTMLDivElement>(null);
  // The arrows beside the picture get to batters that are out of sight here.
  React.useLayoutEffect(() => {
    const box = list.current;
    const one = box?.querySelector<HTMLElement>("[data-chosen=true]");
    if (!box || !one) return;
    const top = one.offsetTop - box.scrollTop;
    if (top >= 0 && top + one.offsetHeight <= box.clientHeight) return;
    box.scrollTop = one.offsetTop - (box.clientHeight - one.offsetHeight) / 2;
  }, [batters, chosen]);
  return (
    <Group>
      <Legend>Batter</Legend>
      <Choices ref={list} data-testid="practice-batter">
        {batters.map(({ id, name: who, position, handedness }) => (
          <Choice key={id} data-chosen={id === chosen}>
            <input
              type="radio"
              name={name}
              value={id}
              checked={id === chosen}
              onChange={() => onChoose(id)}
            />
            <strong>{who}</strong>
            <span>
              {position}, {BATS[handedness].toLowerCase()}
            </span>
          </Choice>
        ))}
      </Choices>
    </Group>
  );
};

export default BatterList;
