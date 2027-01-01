import * as React from "react";

import { setGameMoment } from "@shared/utils/gameMoment";
import { holdMenuMusic } from "@shared/utils/menuMusic";

import { PracticeReport } from "../../utils/practiceReport";

export function usePitchReport(cancel: () => void, active: boolean) {
  React.useEffect(() => {
    if (!active) return;
    setGameMoment("practice");
    return () => setGameMoment(null);
  }, [active]);
  const ref = React.useRef<PracticeReport | null>(null);
  React.useEffect(() => {
    const report = (ref.current ??= new PracticeReport("pitching", "real"));
    let since = document.hidden ? null : performance.now();
    const flush = () => {
      cancel();
      if (since !== null) report.watched((performance.now() - since) / 1000);
      since = null;
      report.send();
    };
    function visible() {
      if (document.hidden) flush();
      else since ??= performance.now();
    }
    holdMenuMusic(true);
    window.addEventListener("blur", cancel);
    window.addEventListener("pagehide", flush);
    window.addEventListener("pageshow", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("pageshow", visible);
      document.removeEventListener("visibilitychange", visible);
      flush();
      holdMenuMusic(false);
    };
  }, [cancel]);
  return ref;
}
