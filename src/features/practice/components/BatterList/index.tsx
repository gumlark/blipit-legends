import * as React from "react";

import type { TeamPlayer } from "@storage/types";

import { BATS } from "../../utils/batterFacts";
import { Choice, Choices, Group, Legend } from "./styles";

interface Props {
  batters: readonly TeamPlayer[];
  chosen: string;
  onChoose: (id: string) => void;
}

/** Everybody who can bat, to tap. On phones they are a row, so that the picture stays in view. */
const BatterList: React.FunctionComponent<Props> = ({ batters, chosen, onChoose }) => {
  const name = React.useId();
  const list = React.useRef<HTMLDivElement>(null);
  // Last time's batter may be far along the row.
  React.useLayoutEffect(() => {
    const row = list.current;
    const one = row?.querySelector<HTMLElement>("[data-chosen=true]");
    if (!row || !one) return;
    row.scrollLeft = one.offsetLeft - (row.clientWidth - one.offsetWidth) / 2;
    row.scrollTop = one.offsetTop - (row.clientHeight - one.offsetHeight) / 2;
  }, [batters]);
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
