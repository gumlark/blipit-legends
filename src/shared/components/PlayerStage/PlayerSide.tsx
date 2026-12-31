import * as React from "react";

import { Side } from "./listStyles";
import PlayerList, { type PlayerGroup } from "./PlayerList";

interface Props {
  groups: readonly PlayerGroup[];
  chosen: string;
  onChoose: (id: string) => void;
}

/** The list that stays beside the picture on a desktop. */
const PlayerSide: React.FunctionComponent<Props> = ({ groups, chosen, onChoose }) => {
  const box = React.useRef<HTMLElement>(null);
  const one = React.useRef<HTMLButtonElement>(null);
  // The arrows below the picture get to players that are out of sight here.
  React.useLayoutEffect(() => {
    if (!box.current || !one.current) return;
    const { scrollTop, clientHeight } = box.current;
    const { offsetTop, offsetHeight } = one.current;
    if (offsetTop >= scrollTop && offsetTop + offsetHeight <= scrollTop + clientHeight) return;
    box.current.scrollTop = offsetTop - (clientHeight - offsetHeight) / 2;
  }, [chosen]);
  return (
    <Side ref={box} aria-label="Players" data-testid="player-side">
      <PlayerList
        groups={groups}
        chosen={chosen}
        // Whoever is open already is nobody new.
        onChoose={(id) => id !== chosen && onChoose(id)}
        chosenRef={one}
      />
    </Side>
  );
};

export default PlayerSide;
