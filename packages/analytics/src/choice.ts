import { chooserDisclosed } from "./profiles";
import { DAY_MS, newId, VISITOR } from "./storage";
import type { Answer } from "./types";

/**
 * The answer every BlipIt sports game and the home page share, and the ID of a player who said
 * OK, in cookies that only blipit.net and its subdomains can read. Each has its own clock.
 */
export interface Choice {
  answer: Answer;
  offline?: true;
  revision?: number;
  at: number;
}

const OFFLINE_DEFAULT_FROM = Date.UTC(2026, 11, 31);
const ANSWER = "blipit_player";
const PLAYER = "blipit_id";
/** A yes or a no lasts this long from the day it was given. Visits don't extend it. */
export const ANSWER_LASTS_MS = 365 * DAY_MS;
/** The ID lasts this long from the last visit, and never longer than the yes. */
export const ID_LASTS_MS = 180 * DAY_MS;
/** "Don't count me" lasts until changed: the longest a browser keeps a cookie, set anew each visit. */
const OFF_LASTS_MS = 400 * DAY_MS;

export const validAge = (at: unknown): at is number =>
  Number.isSafeInteger(at) &&
  Date.now() - (at as number) >= 0 &&
  Date.now() - (at as number) < ANSWER_LASTS_MS;

const readCookie = (win: Window, name: string): string | undefined => {
  try {
    const found = win.document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
    return found?.slice(name.length + 1);
  } catch {
    /* Cookies blocked: nobody is recognized. */
  }
};

/** A lifetime of nothing deletes the cookie. */
const writeCookie = (win: Window, name: string, value: string, lastsMs: number): void => {
  const { hostname, protocol } = win.location;
  const shared = hostname === "blipit.net" || hostname.endsWith(".blipit.net");
  try {
    win.document.cookie = [
      `${name}=${value}`,
      `Max-Age=${Math.floor(lastsMs / 1000)}`,
      "Path=/",
      "SameSite=Lax",
      ...(shared ? ["Domain=blipit.net"] : []),
      ...(protocol === "https:" ? ["Secure"] : []),
    ].join("; ");
  } catch {
    /* Cookies blocked: the choice holds on this page. */
  }
};

export const readChoice = (win: Window): Choice | undefined => {
  try {
    const { a, at, offline, revision } = JSON.parse(decodeURIComponent(readCookie(win, ANSWER)!));
    if (a === "off") return { answer: a, at: Date.now() };
    if ((a === "yes" || a === "no") && validAge(at))
      return {
        answer: a,
        at,
        // A valid OK issued before the switch has neither field. Never default a malformed change to on.
        ...(a === "yes" &&
          at >= OFFLINE_DEFAULT_FROM &&
          revision === undefined &&
          offline === undefined && { revision: 1, offline: true as const }),
        ...(a === "yes" &&
          Number.isSafeInteger(revision) &&
          revision > 0 && { revision, ...(offline === 1 && { offline: true as const }) }),
      };
  } catch {
    /* No answer yet, or a damaged one. */
  }
};

export const readId = (win: Window): string | undefined => {
  const id = readCookie(win, PLAYER);
  return id && VISITOR.test(id) && readChoice(win)?.answer === "yes" ? id : undefined;
};

/** Only a yes has an ID: any other answer deletes it. */
export const writeChoice = (win: Window, { answer, at, offline, revision }: Choice): void => {
  // The day only: a time to the millisecond would nearly single out a player who declined.
  const day = answer === "off" ? undefined : Math.floor(at / DAY_MS) * DAY_MS;
  const lasts = day === undefined ? OFF_LASTS_MS : day + ANSWER_LASTS_MS - Date.now();
  writeCookie(
    win,
    ANSWER,
    encodeURIComponent(
      JSON.stringify({
        a: answer,
        at: day,
        ...(answer === "yes" && revision && { revision, ...(offline && { offline: 1 }) }),
        ...(answer === "yes" && chooserDisclosed() && { chooser: 1 }),
      }),
    ),
    lasts,
  );
  if (answer !== "yes") forgetId(win);
};

export const forgetId = (win: Window): void => writeCookie(win, PLAYER, "", 0);

/** On each visit after a yes. An ID that lapsed under a yes that still holds is replaced. */
export const renewId = (win: Window, at: number): void => {
  const lasts = Math.min(ID_LASTS_MS, at + ANSWER_LASTS_MS - Date.now());
  writeCookie(win, PLAYER, readId(win) ?? newId(), lasts);
};
