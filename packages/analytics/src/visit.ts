import { DATES, DAY_MS, newId, TAB, VISITOR } from "./storage";
import type { Reporter } from "./types";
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

export function createVisit(
  win: Window,
  report: Reporter,
  mayRemember: boolean,
  playerId: () => string | undefined,
) {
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
  // The end of the ID shows that it changed. The tab keeps no more of it: it may hold on to it
  // after a No thanks in another window.
  const idEnd = () => (report.answer === "yes" ? playerId()?.slice(-4) : undefined);
  /** The end of the player ID the saved visit was kept under. */
  let keptFor: string | undefined;
  const keepTab = () => {
    if (!mayRemember || !canSend()) return;
    try {
      keptFor = idEnd();
      const kept = { visit, tabId, began, facts, player: keptFor };
      win.sessionStorage.setItem(TAB, JSON.stringify(kept));
    } catch {
      /* In memory only. */
    }
  };
  // Restore only local state while the separate network permission is pending.
  const startVisit = (mayRestore: () => boolean) => {
    if (mayRemember && mayRestore()) {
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
          // A saved visit goes on only under the ID it was saved with, or again without one. So a
          // reload never joins what follows a No thanks or a new OK to what came before, nor the
          // other way round.
          tab.player === idEnd() &&
          validWeek(saved?.first_week) &&
          [saved.returning, saved.new_day, saved.new_week].every(
            (value) => typeof value === "boolean",
          )
        ) {
          visit = tab.visit;
          tabId = tab.tabId;
          began = tab.began;
          keptFor = tab.player;
          const { returning, first_week, new_day, new_week } = saved;
          facts = { returning, first_week, new_day, new_week };
          return;
        }
      } catch {
        /* A tab without storage gets a fresh visit. */
      }
    }
    visit ??= newId();
    tabId = visit;
  };
  /** The recorder names its visits itself; events then belong to the one being recorded. */
  report.follow = (next) => {
    visit = next;
    keepTab();
  };
  /** Events go out under the player's ID after an OK, and otherwise under this tab's. */
  Object.defineProperty(report, "tabId", {
    get: () => (report.answer === "yes" && !report.isTest && playerId()) || tabId,
  });
  Object.defineProperty(report, "visit", {
    get() {
      // PostHog keeps no visit longer than a day, and an installed game can stay open for weeks.
      if (Date.now() - began >= DAY_MS) {
        playedBefore = true;
        facts = undefined;
        began = Date.now();
        tabId = newId();
        report.follow(tabId);
        try {
          // A player's ID stays as it is, and PostHog starts its own new visit. Handing the recorder
          // this tab's ID would take the recording off the player's.
          if (report.tabId === tabId) report.onTabRollover?.(tabId);
        } catch {
          // A blocked recorder must not prevent the game from reporting the new visit.
        }
      }
      return visit;
    },
  });

  const restart = () => {
    visit = newId();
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
    } else if (keptFor !== idEnd()) {
      keepTab(); // The OK came after the visit was saved.
    }

    return facts;
  };
  /** An OK that this visit goes on under is saved with it at once, for a reload before an event. */
  const answered = () => {
    if (facts && keptFor !== idEnd()) keepTab();
  };
  return { startVisit, restart, answered, details, tab: () => tabId };
}
