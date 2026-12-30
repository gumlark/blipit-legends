import * as React from "react";

import { useHeaderAction } from "@feat/gameplay/context/headerActions";
import HelpWindow from "@feat/help/components/HelpWindow";
import { HELP_HOME } from "@feat/help/helpAddress";
import Icon from "@shared/components/Icon";

import { HelpButton } from "./styles";

type Props = {
  /** Help address to open on, when something on screen needs explaining. Otherwise the last page read. */
  openAt?: string;
  onOpenChange?: (open: boolean) => void;
};

/** The "?" button and its window. Going to `/help/` instead would unmount the game. */
const InstructionsModal: React.FunctionComponent<Props> = ({ openAt, onOpenChange }) => {
  const ref = React.useRef<HTMLDialogElement>(null);
  // The frame is made on the first open and kept, so the help reopens where it was left.
  const [page, setPage] = React.useState<{ src: string; visit: number } | null>(null);

  const open = () => {
    if (openAt || !page) {
      setPage({ src: openAt ?? HELP_HOME, visit: (page?.visit ?? 0) + 1 });
    }
    ref.current?.showModal();
    onOpenChange?.(true);
  };
  const inHeader = useHeaderAction("help", open);

  return (
    <>
      {!inHeader && (
        <HelpButton onClick={open} aria-label="How to play" data-testid="instructions-help-button">
          <Icon name="help" size={20} />
        </HelpButton>
      )}
      <HelpWindow dialogRef={ref} page={page} onClose={() => onOpenChange?.(false)} />
    </>
  );
};

export default InstructionsModal;
