import * as React from "react";

import type { Speed } from "../utils/ladder";
import { type Mode, PracticeReport, type SwingTrial } from "../utils/practiceReport";

/** Reports when the page is hidden, closed or left. */
export const usePracticeReport = (
  mode: Mode,
  speed: Speed,
  trial?: SwingTrial,
): React.RefObject<PracticeReport | null> => {
  const report = React.useRef<PracticeReport | null>(null);
  const first = React.useRef(speed);
  React.useEffect(() => {
    const mine = new PracticeReport(mode, first.current, trial);
    report.current = mine;
    const send = () => mine.send();
    const onVisibility = () => document.hidden && send();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", send);
    return () => {
      send();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", send);
    };
  }, [mode, trial]);
  React.useEffect(() => report.current?.changeSpeed(speed), [speed]);
  return report;
};
