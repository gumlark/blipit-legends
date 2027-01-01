import {
  type Choice,
  forgetId,
  readChoice,
  readId,
  renewId,
  validAge,
  writeChoice,
} from "./choice";
import type { Answer, Reporter } from "./types";
const ANSWER_KEY = "blipit:recordingAnswer";
// Older builds discard answers they don't recognize. Keep the full opt-out separate.
const OPT_OUT = "blipit:countingOff";
/**
 * Set once this site's own answer has been merged into the shared one: "off" while its flag above
 * only mirrors the shared opt-out. An older build in another tab writes the flag without it.
 */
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
  const freshOptOut = () => get(OPT_OUT) === "1" && get(SHARED) !== "off";
  const localChoice = (): (Choice & { fresh?: boolean }) | undefined => {
    if (get(OPT_OUT) === "1") return { answer: "off", at: Date.now(), fresh: freshOptOut() };
    try {
      const kept = JSON.parse(get(ANSWER_KEY) ?? "null");
      if (!kept) return;
      if (kept.answer === "off") return { answer: "off", at: Date.now(), fresh: !get(SHARED) };
      if (kept.answer === "no" && validAge(kept.at)) {
        // Older records may hold more, such as a device id. Keep the answer and its day only.
        const fresh = kept.version !== 3 || !get(SHARED);
        if (kept.version !== 3) keepNo(kept.at);
        return { answer: "no", at: kept.at, fresh };
      }
    } catch {
      /* Corrupt. Never infer recording permission. */
    }
    drop(ANSWER_KEY);
  };
  /** The shared answer. It takes in this site's own once, and the more private one wins. */
  const sharedChoice = (): Choice | undefined => {
    const shared = readChoice(win);
    const own = localChoice();
    const keep =
      own && (!shared || (own.fresh && PRIVATE[own.answer] > PRIVATE[shared.answer]))
        ? own
        : shared;
    if (keep && (keep !== shared || keep.answer === "off")) writeChoice(win, keep);
    if (keep) {
      put(SHARED, keep.answer === "off" ? "off" : "1");
      // A browser may drop the cookie early, so "Don't count me" is kept on this site as well.
      if (keep.answer === "off") put(OPT_OUT, "1");
      else drop(OPT_OUT);
    }
    return keep;
  };
  const optedOut = () => {
    if (environment !== "production") return false;
    const shared = readChoice(win)?.answer;
    return shared === "off" || (get(OPT_OUT) === "1" && (!shared || freshOptOut()));
  };
  const keptAnswer = (): Answer | undefined => {
    if (!mayRemember) return;
    const kept = sharedChoice();
    if (kept?.answer === "yes") {
      if (kept.offline && !readId(win))
        writeChoice(win, {
          answer: "yes",
          at: kept.at,
          revision: (kept.revision ?? 1) + 1,
          offline: true,
        });
      renewId(win, kept.at);
    }
    return kept?.answer;
  };
  /** Hands this site's older answer to the shared cookie, and makes no ID. */
  const share = () => void sharedChoice();
  /** Only a player who said OK has one. */
  const playerId = () => (mayRemember ? readId(win) : undefined);
  const keep = (answer: Answer) => {
    const at = Date.now();
    // A new OK starts a new ID, also where only the answer's cookie was lost.
    if (answer === "yes") {
      // A stale OK must not reset an explicit switch or move an older OK past the cutoff.
      if (readChoice(win)?.answer === "yes") return;
      forgetId(win);
    }
    writeChoice(win, { answer, at });
    if (answer === "yes") renewId(win, at);
    put(SHARED, answer === "off" ? "off" : "1");
    if (answer === "no") keepNo(at);
    else drop(ANSWER_KEY);
  };

  /** Set once a page's reporter is attached. */
  let catchUp = () => {};

  const attach = (
    report: Reporter,
    forget: () => void,
    visit: { restart: () => void; answered: () => void },
  ) => {
    /** The player ID this page's visit goes by. */
    let inUse: string | undefined;
    let started = false;
    const applyAnswer = (answer: Answer | undefined) => {
      if (answer === report.answer) return;
      const before = report.answer;
      report.answer = answer;
      if (answer === "off") forget();
      // Nothing after a yes is taken back is to be joined to what came before, and nor is a new
      // OK to what came after a No thanks.
      const afterNo = before === "no" && answer === "yes";
      const profileStarted = started && answer === "yes" && report.browserProfileId;
      if (answer === "off" || before === "off" || before === "yes" || afterNo || profileStarted)
        visit.restart();
      inUse = answer === "yes" ? playerId() : undefined;
      visit.answered();
    };
    // Another window may have said No thanks, or said it and then OK again. This one must not
    // wait to be looked at.
    catchUp = () => {
      if (!mayRemember || report.answer === "off") return;
      // Taken up at once, so that events still waiting are dropped, whatever is answered next.
      if (optedOut()) return applyAnswer("off");
      if (report.answer === "no") return;
      // Also before this window knew an answer: a later OK is not to be joined to what it counts now.
      if (readChoice(win)?.answer === "no") return applyAnswer("no");
      if (report.answer !== "yes") return;
      const id = playerId();
      // Also when the ID's cookie is gone: what follows is not to share a visit with it.
      if (id === inUse) return;
      inUse = id;
      visit.restart();
    };
    report.readAnswer = () => {
      catchUp();
      const kept = keptAnswer();
      // Where the browser keeps nothing, "Don't count me" holds until the page is gone.
      if (kept || report.answer !== "off") applyAnswer(kept);
    };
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
      if (answer === "yes") report.flushOffline?.();
    };
    report.readAnswer();
    started = true;
  };
  return { attach, optedOut, playerId, share, catchUp: () => catchUp() };
}
