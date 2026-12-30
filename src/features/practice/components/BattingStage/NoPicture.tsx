import * as React from "react";

import type { FailureReason } from "@blipit/broadcast/analytics/events";

import { Paused, Tool } from "./styles";

interface Props {
  cause?: FailureReason;
  /** The ballpark was on screen before it went away. */
  wasShown: boolean;
  /** Not under the header's menu, which closes when the focus goes elsewhere. */
  takesFocus: boolean;
  onTryAgain: () => void;
  onLeave: () => void;
}

type Words = readonly [what: string, whatToDo: string];
const wordsFor = (wasShown: boolean, cause?: FailureReason): Words => {
  if (cause === "download")
    return navigator.onLine
      ? ["The ballpark didn't download.", "Check your connection, then try again."]
      : ["You're offline.", "Batting practice isn't saved on this device yet. Connect, then try again."]; // prettier-ignore
  if (cause === "old_version")
    return [
      "BlipIt has a new version.",
      "Choose Update now when it appears. If it doesn't, close every BlipIt window and open it again.",
    ];
  const again = "If this keeps happening, reload the page.";
  return wasShown
    ? ["We lost the picture.", `Your hits are kept. Try again to keep batting. ${again}`]
    : ["The ballpark didn't open.", `Try again. ${again}`];
};

/** In place of a picture that didn't come or didn't stay. */
const NoPicture: React.FunctionComponent<Props> = ({
  cause,
  wasShown,
  takesFocus,
  onTryAgain,
  onLeave,
}) => {
  const [what, whatToDo] = wordsFor(wasShown, cause);
  return (
    <Paused data-tool data-testid="practice-no-picture">
      <span role="alert">
        {what} <small>{whatToDo}</small>
      </span>
      <Tool type="button" autoFocus={takesFocus} onClick={onTryAgain}>
        Try again
      </Tool>
      <Tool type="button" onClick={onLeave}>
        Choose another player
      </Tool>
    </Paused>
  );
};

export default NoPicture;
