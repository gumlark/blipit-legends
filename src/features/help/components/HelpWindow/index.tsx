import * as React from "react";

import { HELP_CLOSE_MESSAGE, HELP_FRAME_NAME } from "@feat/help/helpAddress";
import Icon from "@shared/components/Icon";

import { CloseXButton, Dialog, DialogHeader, DialogTitle, HelpFrame } from "./styles";

type Props = {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  /** The page to show. A new `visit` makes a new frame: changing `src` would add to the history. */
  page: { src: string; visit: number } | null;
  /** Links to pages of the app become plain text: another tab could cost what was typed here. */
  isOverForm?: boolean;
  /** Runs however it was closed: a button, the backdrop, Escape or the phone's Back. */
  onClose: () => void;
};

/**
 * The window that frames the help site, so that whatever is under it stays as it is. The page's
 * side of this is `help-site/src/scripts/inGame.ts`.
 */
const HelpWindow: React.FunctionComponent<Props> = ({ dialogRef, page, isOverForm, onClose }) => {
  const frameRef = React.useRef<HTMLIFrameElement>(null);
  const close = () => dialogRef.current?.close();

  React.useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const fromHelp = event.source !== null && event.source === frameRef.current?.contentWindow;
      if (fromHelp && event.data === HELP_CLOSE_MESSAGE) dialogRef.current?.close();
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [dialogRef]);

  // Only a press on the backdrop has the dialog itself as its target. The position check then
  // leaves out the dialog's own edges.
  const handleClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    const rect = dialogRef.current?.getBoundingClientRect();
    if (!rect || e.target !== dialogRef.current) return;
    const outside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (outside) close();
  };

  return (
    <Dialog
      ref={dialogRef}
      onClick={handleClick}
      onClose={onClose}
      aria-label="How to Play"
      data-testid="instructions-modal"
    >
      <DialogHeader>
        <DialogTitle>
          <Icon name="help" /> Help
        </DialogTitle>
        <CloseXButton
          type="button"
          onClick={close}
          aria-label="Close"
          data-testid="instructions-close-button"
        >
          <Icon name="close" />
        </CloseXButton>
      </DialogHeader>
      {page && (
        <HelpFrame
          key={page.visit}
          ref={frameRef}
          src={page.src}
          name={HELP_FRAME_NAME}
          title="How to Play"
          data-over-form={isOverForm || undefined}
          data-testid="instructions-frame"
        />
      )}
    </Dialog>
  );
};

export default HelpWindow;
