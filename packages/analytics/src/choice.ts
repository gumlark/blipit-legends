import { DAY_MS, VISITOR } from "./storage";
import type { Answer } from "./types";

/**
 * The answer every BlipIt sports game and the home page share, in a cookie that only blipit.net
 * and its subdomains can read. A yes carries the player's ID, and only a yes does.
 */
export interface Choice {
  answer: Answer;
  at: number;
  id?: string;
}

const NAME = "blipit_player";
/** A yes or a no lasts this long from the day it was given. Visits don't extend it. */
export const ANSWER_LASTS_MS = 180 * DAY_MS;
/** "Don't count me" lasts until changed: the longest a browser keeps a cookie, set anew each visit. */
const OFF_LASTS_MS = 400 * DAY_MS;

export const validAge = (at: unknown): at is number =>
  Number.isSafeInteger(at) &&
  Date.now() - (at as number) >= 0 &&
  Date.now() - (at as number) < ANSWER_LASTS_MS;

export const readChoice = (win: Window): Choice | undefined => {
  try {
    const found = win.document.cookie.split("; ").find((part) => part.startsWith(`${NAME}=`));
    if (!found) return;
    const { a, at, id } = JSON.parse(decodeURIComponent(found.slice(NAME.length + 1)));
    if (a === "off") return { answer: a, at };
    if (!validAge(at)) return;
    if (a === "no") return { answer: a, at };
    if (a === "yes" && typeof id === "string" && VISITOR.test(id)) return { answer: a, at, id };
  } catch {
    /* Cookies blocked or damaged: nobody is recognized. */
  }
};

export const writeChoice = (win: Window, { answer, at, id }: Choice): void => {
  const { hostname, protocol } = win.location;
  const lasts = answer === "off" ? OFF_LASTS_MS : at + ANSWER_LASTS_MS - Date.now();
  const shared = hostname === "blipit.net" || hostname.endsWith(".blipit.net");
  try {
    win.document.cookie = [
      `${NAME}=${encodeURIComponent(JSON.stringify({ a: answer, at, id }))}`,
      `Max-Age=${Math.floor(lasts / 1000)}`,
      "Path=/",
      "SameSite=Lax",
      ...(shared ? ["Domain=blipit.net"] : []),
      ...(protocol === "https:" ? ["Secure"] : []),
    ].join("; ");
  } catch {
    /* Cookies blocked: the choice holds on this page. */
  }
};
