import * as React from "react";

import { Title } from "@shared/components/ConfirmWindow/styles";
import { useQuestionWindow } from "@shared/components/ConfirmWindow/useQuestionWindow";
import Icon from "@shared/components/Icon";

import { Close, Listed, Top, WideWindow } from "./listStyles";
import PlayerList, { type PlayerGroup } from "./PlayerList";

interface Props {
  groups: readonly PlayerGroup[];
  chosen: string;
  onChoose: (id: string) => void;
  onClose: () => void;
}

/** Everybody in a window of its own, where there is no room for a list beside the picture. */
const ChooseWindow: React.FunctionComponent<Props> = ({ groups, chosen, onChoose, onClose }) => {
  const { windowProps, focusRef, unlessTooSoon } = useQuestionWindow(onClose);
  const id = React.useId();
  // Whoever is chosen has the focus, so they are in view, but at the very edge.
  React.useLayoutEffect(() => {
    // Newer browsers answer with a promise, which an effect must not return.
    void focusRef.current?.scrollIntoView?.({ block: "center" });
  }, [focusRef]);
  return (
    <WideWindow
      {...windowProps}
      role="dialog"
      aria-labelledby={id}
      data-testid="choose-player-window"
    >
      <Top>
        <Title id={id}>Choose a player</Title>
        <Close type="button" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={20} />
        </Close>
      </Top>
      <Listed>
        <PlayerList
          groups={groups}
          chosen={chosen}
          // A double tap on the name must not also pick whoever turns up under the finger.
          onChoose={(id, tap) => unlessTooSoon(() => onChoose(id))(tap)}
          chosenRef={focusRef}
        />
      </Listed>
    </WideWindow>
  );
};

export default ChooseWindow;
