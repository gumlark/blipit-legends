import { forgetVisits } from "./storage";
import { readVisitDates, takeVisitDates } from "./visit";

/**
 * What goes with a player from one BlipIt address to another, besides the games: "Don't count me",
 * a "No thanks" to recording, and the dates of past visits. A yes to recording stays behind, so the
 * new address asks again.
 */
interface Carried {
  off?: boolean;
  /** When the player said no. */
  no?: number;
  dates?: string;
}

const ANSWER_KEY = "blipit:recordingAnswer";
const OPT_OUT = "blipit:countingOff";

const kept = (win: Window): { answer?: unknown; at?: unknown } => {
  try {
    return JSON.parse(win.localStorage.getItem(ANSWER_KEY) ?? "null") ?? {};
  } catch {
    return {};
  }
};

/**
 * What this address has to hand on, an empty object when there is nothing. Null only when storage
 * can't be read: the new address must not take that for "nothing".
 */
export const readCarried = (win: Window): string | null => {
  try {
    const { answer, at } = kept(win);
    if (win.localStorage.getItem(OPT_OUT) === "1" || answer === "off")
      return JSON.stringify({ off: true });
    const carried: Carried = {
      no: answer === "no" && typeof at === "number" ? at : undefined,
      dates: readVisitDates(win) ?? undefined,
    };
    return JSON.stringify(carried);
  } catch {
    return null; // Storage blocked.
  }
};

/** Takes it over on the new address. It only ever makes things more private than they are here. */
export const takeCarried = (win: Window, text: string): void => {
  try {
    const { off, no, dates } = JSON.parse(text) as Carried;
    if (off === true) {
      win.localStorage.setItem(OPT_OUT, "1");
      win.localStorage.removeItem(ANSWER_KEY);
      forgetVisits(win, true);
      return;
    }
    if (win.localStorage.getItem(OPT_OUT) === "1") return;
    const at = Number.isSafeInteger(no) && no! <= Date.now() ? no! : undefined;
    // A "no" given here, or a later one, stands.
    if (at !== undefined && kept(win).answer !== "no")
      win.localStorage.setItem(ANSWER_KEY, JSON.stringify({ version: 2, answer: "no", at }));
    if (typeof dates === "string") takeVisitDates(win, dates);
  } catch {
    /* Damaged or blocked: this address keeps its own. */
  }
};
