import * as React from "react";

import type { FailureReason } from "@blipit/broadcast/analytics/events";

import { Paused, Tool } from "./styles";

interface Props {
  cause?: FailureReason;
  /** Not under the header's menu, which closes when the focus goes elsewhere. */
  takesFocus: boolean;
  onTryAgain: () => void;
  onLeave: () => void;
}

const whatToDo = (cause?: FailureReason): string => {
  if (cause === "download")
    return navigator.onLine
      ? "It could not be downloaded. Check your connection, then try again."
      : "You're offline and 3D isn't saved on this device yet. Connect, then try again.";
  if (cause === "old_version")
    return "BlipIt has a new version, and 3D needs it. Choose Update now when it appears. If it doesn't, close every BlipIt window and open BlipIt again.";
  return "Your level and hits are kept. If it stops again, reload the page.";
};

/** In place of a picture that didn't come or didn't stay. */
const NoPicture: React.FunctionComponent<Props> = ({ cause, takesFocus, onTryAgain, onLeave }) => (
  <Paused data-tool data-testid="practice-no-picture">
    <span role="alert">
      The 3D picture isn&apos;t working. <small>{whatToDo(cause)}</small>
    </span>
    <Tool type="button" autoFocus={takesFocus} onClick={onTryAgain}>
      Try again
    </Tool>
    <Tool type="button" onClick={onLeave}>
      Choose another player
    </Tool>
  </Paused>
);

export default NoPicture;
