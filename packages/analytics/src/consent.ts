import { DAY_MS, VISITOR } from "./storage";
import type { Answer, Reporter } from "./types";
const ANSWER_KEY = "blipit:recordingAnswer";
// Recording permission expires. A full opt-out lasts until the player changes it.
const ANSWER_LASTS_MS = 180 * DAY_MS;
// Older builds discard answers they don't recognize. Keep the full opt-out separate.
const OPT_OUT = "blipit:countingOff";

export function consent(win: Window, environment: Reporter["environment"], mayRemember: boolean) {
  const optedOut = () => {
    if (environment !== "production") return false;
    try {
      return win.localStorage.getItem(OPT_OUT) === "1";
    } catch {
      return false; // The in-memory choice still applies.
    }
  };
  const removeAnswer = () => {
    try {
      win.localStorage.removeItem(ANSWER_KEY);
    } catch {
      /* This page still honors the choice. */
    }
  };
  const saveAnswer = (answer: Answer, at: number) => {
    try {
      win.localStorage.setItem(ANSWER_KEY, JSON.stringify({ version: 2, answer, at }));
    } catch {
      removeAnswer();
    }
  };
  const keptAnswer = (): Answer | undefined => {
    if (!mayRemember) return;
    if (optedOut()) return "off";
    try {
      const kept = JSON.parse(win.localStorage.getItem(ANSWER_KEY) ?? "null");
      if (!kept) return;
      if (kept.version === 2 && kept.answer === "off") return "off";
      const age = Date.now() - kept.at;
      const validYes =
        kept.answer === "yes" &&
        (kept.version === 2 ||
          (kept.version === undefined &&
            typeof kept.visitor === "string" &&
            VISITOR.test(kept.visitor)));
      if (
        Number.isSafeInteger(kept.at) &&
        age >= 0 &&
        age < ANSWER_LASTS_MS &&
        (kept.answer === "no" || validYes)
      ) {
        // Migrate the old answer without retaining its device id or extending consent.
        if (kept.version !== 2 || "visitor" in kept) saveAnswer(kept.answer, kept.at);
        return kept.answer;
      }
      removeAnswer();
    } catch {
      // Storage unavailable or corrupt. Never infer recording permission.
    }
  };

  const attach = (report: Reporter, forget: () => void, restart: () => void) => {
    const applyAnswer = (answer: Answer | undefined) => {
      if (answer === report.answer) return;
      const wasOff = report.answer === "off";
      report.answer = answer;
      if (answer === "off") forget();
      if (answer === "off" || wasOff) restart();
    };
    report.readAnswer = () => applyAnswer(keptAnswer());
    report.setAnswer = (answer) => {
      if (!mayRemember || !["yes", "no", "off"].includes(answer)) return;
      if (answer === "off") {
        applyAnswer("off");
        removeAnswer();
        try {
          win.localStorage.setItem(OPT_OUT, "1");
        } catch {
          saveAnswer("off", Date.now());
        }
        return;
      }
      // A stale recording prompt must not cancel another tab's opt-out.
      if (report.answer !== "off" && optedOut()) return applyAnswer("off");
      saveAnswer(answer, Date.now());
      if (report.answer === "off") {
        try {
          win.localStorage.removeItem(OPT_OUT);
        } catch {
          return;
        }
      }
      applyAnswer(answer);
    };
    report.readAnswer();
  };
  return { attach, optedOut };
}
