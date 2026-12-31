import { DATES, DAY_MS, TAB, VISITOR } from "./storage";
import type { Reporter } from "./types";
// PostHog groups a visit's events by a UUID version 7: the time, then random digits.
const newVisit = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const now = Date.now();
  new DataView(bytes.buffer).setUint32(0, Math.floor(now / 2 ** 16));
  new DataView(bytes.buffer).setUint16(4, now % 2 ** 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
};

// The help that opens inside a game belongs to that game's visit.
const visitAround = (window: Window) => {
  try {
    return window.parent.blipitReport?.visit;
  } catch {
    return undefined; // Another site's frame.
  }
};

// Same fields as Verticopolis Web. Only fixed booleans and a Monday can leave storage.
const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const monday = (ms: number) => dateOf(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS);
const validDate = (day: unknown): day is string =>
  typeof day === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day)) &&
  dateOf(Date.parse(day)) === day;
const validWeek = (week: unknown): week is string =>
  week === "earlier" || (validDate(week) && monday(Date.parse(week)) === week);
const read = (store: Storage, key: string) => {
  try {
    return JSON.parse(store.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

const validNote = (note: { first?: unknown; made?: unknown; day?: unknown } | null) =>
  validDate(note?.made) && validDate(note.day) && note.day >= note.made && validWeek(note.first);

/** The dates of past visits, to hand on to another address. Null when none are kept. */
export const readVisitDates = (win: Window): string | null => {
  const note = read(win.localStorage, DATES);
  return validNote(note) ? JSON.stringify(note) : null;
};

/**
 * Takes over the dates from the address a player moved from, so that they don't count as new.
 * Only an older history replaces what is noted here, and nothing is noted for an opt-out.
 */
export const takeVisitDates = (win: Window, dates: string): void => {
  try {
    const old = JSON.parse(dates);
    const here = read(win.localStorage, DATES);
    if (!validNote(old) || win.localStorage.getItem("blipit:countingOff") === "1") return;
    if (validNote(here) && here.made <= old.made) return;
    const day = validNote(here) && here.day > old.day ? here.day : old.day;
    win.localStorage.setItem(DATES, JSON.stringify({ first: old.first, made: old.made, day }));
  } catch {
    /* Damaged or blocked: this address keeps its own. */
  }
};

export function createVisit(win: Window, report: Reporter, mayRemember: boolean) {
  const canSend = report.canSend;
  let playedBefore = false;
  const countVisit = (now: number) => {
    const today = dateOf(now);
    const week = monday(now);
    const note = read(win.localStorage, DATES);
    const expiry = new Date(note?.made);
    expiry.setUTCMonth(expiry.getUTCMonth() + 13);
    const active =
      validDate(note?.made) &&
      note.made <= today &&
      now < expiry.getTime() &&
      validDate(note.day) &&
      note.day >= note.made &&
      note.day <= today &&
      validWeek(note.first);
    const returning = active || playedBefore;
    const first = active ? note.first : returning ? "earlier" : week;
    const facts = {
      returning,
      first_week: first,
      new_day: !active || note.day !== today,
      new_week: !active || monday(Date.parse(note.day)) !== week,
    };
    win.localStorage.setItem(
      DATES,
      JSON.stringify({ first, made: active ? note.made : today, day: today }),
    );
    return facts;
  };

  let began = Date.now();

  let visit = visitAround(win);
  let tabId: string;
  let facts: Partial<ReturnType<typeof countVisit>> | undefined;
  const keepTab = () => {
    if (!mayRemember || !canSend()) return;
    try {
      win.sessionStorage.setItem(TAB, JSON.stringify({ visit, tabId, began, facts }));
    } catch {
      /* In memory only. */
    }
  };
  const startVisit = () => {
    if (mayRemember && canSend()) {
      try {
        playedBefore = win.localStorage.getItem("ballgame:studioIntroSeen") === "1";
        const tab = read(win.sessionStorage, TAB);
        const saved = tab?.facts;
        if (
          typeof tab?.visit === "string" &&
          VISITOR.test(tab.visit) &&
          typeof tab.tabId === "string" &&
          VISITOR.test(tab.tabId) &&
          Number.isSafeInteger(tab.began) &&
          began >= tab.began &&
          began - tab.began < DAY_MS &&
          (!visit || visit === tab.visit) &&
          validWeek(saved?.first_week) &&
          [saved.returning, saved.new_day, saved.new_week].every(
            (value) => typeof value === "boolean",
          )
        ) {
          visit = tab.visit;
          tabId = tab.tabId;
          began = tab.began;
          const { returning, first_week, new_day, new_week } = saved;
          facts = { returning, first_week, new_day, new_week };
          return;
        }
      } catch {
        /* A tab without storage gets a fresh visit. */
      }
    }
    visit ??= newVisit();
    tabId = visit;
  };
  /** The recorder names its visits itself; events then belong to the one being recorded. */
  report.follow = (next) => {
    visit = next;
    keepTab();
  };
  Object.defineProperty(report, "tabId", { get: () => tabId });
  Object.defineProperty(report, "visit", {
    get() {
      // PostHog keeps no visit longer than a day, and an installed game can stay open for weeks.
      if (Date.now() - began >= DAY_MS) {
        playedBefore = true;
        facts = undefined;
        began = Date.now();
        tabId = newVisit();
        report.follow(tabId);
        try {
          report.onTabRollover?.(tabId);
        } catch {
          // A blocked recorder must not prevent the game from reporting the new visit.
        }
      }
      return visit;
    },
  });

  const restart = () => {
    visit = newVisit();
    tabId = visit;
    began = Date.now();
    facts = undefined;
    playedBefore = false;
  };
  const details = () => {
    if (mayRemember && !facts) {
      try {
        facts = countVisit(began);
      } catch {
        facts = {};
      }
      keepTab();
    }

    return facts;
  };
  return { startVisit, restart, details };
}
