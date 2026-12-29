import * as React from "react";

import { EngineContext, EngineGameContext } from "@feat/gameplay/context/engine";
import { useGameContext } from "@feat/gameplay/context/index";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import styled from "styled-components";

import { SubButton } from "./styles";

const Controls = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  min-width: 0;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.textPrimary};

  button {
    min-height: ${({ theme }) => theme.sizes.btnLg};
  }
  button:disabled {
    color: inherit;
    cursor: default;
  }
  [role="status"] {
    flex-basis: 100%;
  }
`;

/** A manager can open this during a play to hold the next delivery, without seeing ahead. */
export default function BuntControl({ side }: { side: 0 | 1 }) {
  const engine = React.useContext(EngineContext);
  const session = React.useContext(EngineGameContext);
  const { dispatch } = useGameContext();
  const gate = usePresentationGate();
  const [open, setOpen] = React.useState(false);
  const opener = React.useRef<HTMLButtonElement>(null);
  const detail = React.useId();
  const hold = gate?.hold;
  const waiting = gate && (!gate.ready || gate.playing || gate.hideLiveBatter);
  const sign = waiting || !session ? null : engine?.buntSign?.(session, side);
  const visible = Boolean(engine?.buntSign && session && (waiting || sign));
  React.useLayoutEffect(() => {
    if (!visible) setOpen(false);
    else if (open) return hold?.();
  }, [open, hold, visible]);
  if (!visible) return null;

  const close = () => {
    setOpen(false);
    opener.current?.focus();
  };
  return (
    <Controls
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <SubButton ref={opener} type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {sign?.active ? "Bunt on" : "Bunt"}
      </SubButton>
      {open && (
        <>
          <span role="status" id={detail}>
            {sign?.detail ?? "Wait for the play to finish."}{" "}
            {hold && "Choose Done to release the next pitch."}
          </span>
          <SubButton
            type="button"
            disabled={!sign?.action}
            aria-describedby={detail}
            onClick={() => sign?.action && dispatch(sign.action)}
          >
            {sign?.active ? "Cancel bunt" : "Call bunt"}
          </SubButton>
          <SubButton type="button" onClick={close}>
            Done
          </SubButton>
        </>
      )}
    </Controls>
  );
}
