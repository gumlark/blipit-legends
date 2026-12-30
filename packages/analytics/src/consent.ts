import { type Choice, readChoice, readId, renewId, validAge, writeChoice } from "./choice";
import type { Answer, Reporter } from "./types";
const ANSWER_KEY = "blipit:recordingAnswer";
// Older builds discard answers they don't recognize. Keep the full opt-out separate.
const OPT_OUT = "blipit:countingOff";
/** Set once this site's own older answer has been merged into the shared one. */
const SHARED = "blipit:choiceShared";

const PRIVATE: Record<Answer, number> = { off: 2, no: 1, yes: 0 };

export function consent(win: Window, environment: Reporter["environment"], mayRemember: boolean) {
  const get = (key: string) => {
    try {
      return win.localStorage.getItem(key);
    } catch {
      return null; // The in-memory choice still applies.
    }
  };
  const put = (key: string, value: string) => {
    try {
      win.localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  };
  const drop = (key: string) => {
    try {
      win.localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  };
  const keepNo = (at: number) => put(ANSWER_KEY, JSON.stringify({ version: 3, answer: "no", at }));
  /** A no or an opt-out kept on this site. A yes is never kept here: older ones are asked again. */
  const localChoice = (): Choice | undefined => {
    if (get(OPT_OUT) === "1") return { answer: "off", at: Date.now() };
    try {
      const kept = JSON.parse(get(ANSWER_KEY) ?? "null");
      if (!kept) return;
      if (kept.answer === "off") return { answer: "off", at: Date.now() };
      if (kept.answer === "no" && validAge(kept.at)) {
        // Older records may hold more, such as a device id. Keep the answer and its day only.
        if (kept.version !== 3) keepNo(kept.at);
        return { answer: "no", at: kept.at };
      }
    } catch {
      /* Corrupt. Never infer recording permission. */
    }
    drop(ANSWER_KEY);
  };
  /** The shared answer. It takes in this site's older one once, and the more private one wins. */
  const sharedChoice = (): Choice | undefined => {
    const shared = readChoice(win);
    const own = localChoice();
    const keep =
      own && (!shared || (!get(SHARED) && PRIVATE[own.answer] > PRIVATE[shared.answer]))
        ? own
        : shared;
    if (keep && (keep !== shared || keep.answer === "off")) writeChoice(win, keep);
    if (keep) {
      put(SHARED, "1");
      // A browser may drop the cookie early, so "Don't count me" is kept on this site as well.
      if (keep.answer === "off") put(OPT_OUT, "1");
      else drop(OPT_OUT);
    }
    if (keep?.answer === "yes") renewId(win, keep.at);
    return keep;
  };
  const optedOut = () =>
    environment === "production" &&
    (readChoice(win)?.answer ?? (get(OPT_OUT) === "1" ? "off" : undefined)) === "off";
  const keptAnswer = (): Answer | undefined => {
    if (mayRemember) return sharedChoice()?.answer;
  };
  /** Only a player who said OK has one. */
  const playerId = () => (mayRemember ? readId(win) : undefined);
  const keep = (answer: Answer) => {
    const at = Date.now();
    writeChoice(win, { answer, at });
    if (answer === "yes") renewId(win, at);
    put(SHARED, "1");
    if (answer === "no") keepNo(at);
    else drop(ANSWER_KEY);
  };

  const attach = (report: Reporter, forget: () => void, restart: () => void) => {
    const applyAnswer = (answer: Answer | undefined) => {
      if (answer === report.answer) return;
      const before = report.answer;
      report.answer = answer;
      if (answer === "off") forget();
      // Nothing after a yes is taken back is to be joined to what came before.
      if (answer === "off" || before === "off" || before === "yes") restart();
    };
    report.readAnswer = () => applyAnswer(keptAnswer());
    report.setAnswer = (answer) => {
      if (!mayRemember || !["yes", "no", "off"].includes(answer)) return;
      if (answer === "off") {
        applyAnswer("off");
        keep("off");
        put(OPT_OUT, "1");
        return;
      }
      // A stale recording prompt must not cancel another tab's opt-out.
      if (report.answer !== "off" && optedOut()) return applyAnswer("off");
      if (report.answer === "off" && get(OPT_OUT) && !drop(OPT_OUT)) return;
      drop(OPT_OUT);
      keep(answer);
      applyAnswer(answer);
    };
    report.readAnswer();
  };
  return { attach, optedOut, playerId, share: keptAnswer };
}
