import * as React from "react";

import { Bar, Working } from "./styles";

type Props = {
  /** What is happening, as in "Saving your team…". Read out when the window opens. */
  children: string;
  /** Follows a window that was just answered, so it takes that window's place right away. */
  isNext?: boolean;
};

/**
 * Says that something is being saved, and keeps every other press away until it is done. Quick work
 * ends before it shows. Render it first and wait for `afterPaint`, then start the work.
 */
const WorkingWindow: React.FunctionComponent<Props> = ({ children, isNext = false }) => {
  const windowRef = React.useRef<HTMLDialogElement>(null);
  const id = React.useId();
  React.useLayoutEffect(() => {
    const dialog = windowRef.current;
    dialog?.showModal();
    // Closing it, rather than only removing it, gives focus back.
    return () => dialog?.close();
  }, []);
  return (
    <Working
      ref={windowRef}
      $isNext={isNext}
      tabIndex={-1}
      aria-labelledby={id}
      onCancel={(event) => event.preventDefault()}
      // Browsers let a second Escape through, whatever the first one was told.
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
      }}
      data-testid="working-window"
    >
      <p id={id}>{children}</p>
      <Bar aria-hidden="true" />
    </Working>
  );
};

export default WorkingWindow;
