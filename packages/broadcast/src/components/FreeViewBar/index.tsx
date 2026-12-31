import * as React from "react";

import { QuietButton } from "../shared.styles";
import { Bar, Hint } from "./styles";

type Props = {
  onReset: () => void;
  onLeave: () => void;
};

const SEEN = "broadcastFreeViewHint";

/** How to fly the camera, the first time only. */
const useHint = (): string | null => {
  const [hint, setHint] = React.useState<string | null>(() => {
    try {
      if (localStorage.getItem(SEEN)) return null;
      localStorage.setItem(SEEN, "1");
    } catch {
      return null;
    }
    return window.matchMedia?.("(pointer: coarse)").matches
      ? "Pinch to get closer. Drag with two fingers to move. Double-tap a spot to go there."
      : "Scroll to get closer. Right-drag to move. Double-click a spot to go there.";
  });
  React.useEffect(() => {
    // Long enough to read, then out of the picture.
    const later = window.setTimeout(() => setHint(null), 9000);
    return () => window.clearTimeout(later);
  }, []);
  return hint;
};

/** Ways out of a free camera that has wandered off. */
const FreeViewBar: React.FunctionComponent<Props> = ({ onReset, onLeave }) => {
  const hint = useHint();
  return (
    <Bar role="group" aria-label="Free view" data-testid="broadcast-free-view">
      <QuietButton type="button" onClick={onReset}>
        Reset view
      </QuietButton>
      <QuietButton type="button" onClick={onLeave}>
        Back to broadcast
      </QuietButton>
      {hint && <Hint>{hint}</Hint>}
    </Bar>
  );
};

export default FreeViewBar;
