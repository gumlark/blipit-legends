import type { QualityLevel } from "@blipit/scene3d/renderer/types";

import { type PictureReport, track } from "../analytics/events";
import type { BroadcastSettings, RenderScale } from "../components/settings";
import { BROADCAST_SETTINGS_KEY } from "../components/settings";
import { isTouch } from "../isTouch";
import { autoQuality, LEVELS, refuse } from "./pictureLevel";

/**
 * A phone that runs out of memory ends the page without a word, loads it again, and the game goes
 * straight back into the picture that was too much for it. So a page leaves a mark while its
 * picture is in front of the viewer. A new page that finds one doesn't repeat what came before.
 */
export const PAGE_DEATHS_KEY = "broadcastPageDeaths";
const TAB_KEY = "broadcastTab";
/** Nobody is trapped by a picture that lasted this long. */
const LASTED_MS = 60_000;
/** A living page says so this often. */
const ALIVE_MS = 3000;
/** Without a sign for this long, the page in another window is gone. */
const GONE_MS = 4 * ALIVE_MS;
/** How long games open without 3D, unless the player asks for it. */
const WITHOUT_MS = 24 * 60 * 60 * 1000;

type Drawn = PictureReport & { resolution: RenderScale };

interface Memory {
  /** The picture that is on right now, or that a page died under. */
  open?: Drawn & { tab: string; seen: number; lasted?: boolean };
  /** Pages that died one after the other, before any picture lasted. */
  deaths?: number;
  /** Until then, games open without 3D. */
  without?: number;
}

/** How to go on: with a lighter picture, without one, or as if nothing happened. */
export type Comeback = "lighter" | "without" | null;

export const KEEPS_STOPPING = "3D keeps stopping on this device. Choose TV to try it again.";

const read = <T extends object>(key: string): Partial<T> => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return stored && typeof stored === "object" ? (stored as Partial<T>) : {};
  } catch {
    return {};
  }
};

/** Private windows and full devices can't remember; then there is nothing to be done. */
const write = (key: string, value: object): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // See above.
  }
};

const change = (patch: Memory): void =>
  write(PAGE_DEATHS_KEY, { ...read<Memory>(PAGE_DEATHS_KEY), ...patch });

/** Survives a page that died, and is not shared with another window. */
const tab = (): string => {
  try {
    const known = sessionStorage.getItem(TAB_KEY);
    if (known) return known;
    const made = crypto.randomUUID();
    sessionStorage.setItem(TAB_KEY, made);
    return made;
  } catch {
    return "unknown";
  }
};

/** Saves settings for a lighter picture than this one. Says whether there is any. */
export const lighterThan = ({ quality, resolution }: Pick<Drawn, "quality" | "resolution">) => {
  const saved = read<BroadcastSettings>(BROADCAST_SETTINGS_KEY);
  const automatic = autoQuality();
  const at = LEVELS.indexOf(quality);
  const isLess = LEVELS.indexOf(automatic) < at;
  const keepsAutomatic = automatic === quality && (saved.quality ?? "auto") === "auto" && at === 0;
  const lower = LEVELS[Math.max(at - 1, 0)];
  const renderScale = Math.min(resolution, 100) as RenderScale;
  if (at === 0 && renderScale === resolution) return false;
  write(BROADCAST_SETTINGS_KEY, {
    ...saved,
    quality: isLess || keepsAutomatic ? "auto" : lower,
    renderScale,
  });
  // The settings on the page listen for this.
  window.dispatchEvent(new StorageEvent("local-storage", { key: BROADCAST_SETTINGS_KEY }));
  return true;
};

const judge = (): Comeback => {
  const { open, deaths = 0 } = read<Memory>(PAGE_DEATHS_KEY);
  if (!open) return null;
  // Another window may be alive and well. A phone's browser that was closed and opened again has
  // a new tab too; on a computer that has other reasons, such as a power cut.
  if (open.tab !== tab() && (!isTouch() || Date.now() - open.seen < GONE_MS)) return null;
  const { quality, resolution, loaded, stage, lasted = false } = open;
  track("broadcast_page_died", { quality, resolution, loaded, stage, lasted });
  // A phone ends a page that takes too much memory. On a computer it was something else.
  if (isTouch()) refuse(quality);
  change({ open: undefined, deaths: lasted ? 0 : deaths + 1 });
  if (lasted) {
    // Heavy enough to end every page after a few minutes, and Automatic never goes there.
    if (quality === "ultra" && isTouch() && lighterThan(open)) return "lighter";
    // After a whole while it may have been the battery. Automatic has learned from it anyway.
    return null;
  }
  if (lighterThan(open) && deaths === 0) return "lighter";
  change({ without: Date.now() + WITHOUT_MS });
  return "without";
};

/** Only a new page can find out how the last one ended: a mark seen later is this page's own. */
let judged: { comeback: Comeback } | undefined;

/**
 * Asked before a game reads the settings, which this changes if the last page died under its
 * picture. React may ask twice before it shows anything, so "lighter" is the answer until
 * `comebackShown`, and "without" until the player asks for 3D.
 */
export const comeBack = (): Comeback => {
  judged ??= { comeback: judge() };
  const { without = 0 } = read<Memory>(PAGE_DEATHS_KEY);
  return without > Date.now() ? "without" : judged.comeback;
};
export const comebackShown = (): void => {
  judged = { comeback: null };
};
/** The player chose how to watch. */
export const allowPicture = (): void => {
  if (judged?.comeback === "without") judged = { comeback: null };
  if (read<Memory>(PAGE_DEATHS_KEY).without) change({ without: undefined });
};

export interface OpenPicture {
  /** It got further, or its resolution changed. */
  update: (now: Partial<Drawn>) => void;
  /** It is gone, whatever the reason. */
  end: () => void;
  readonly drawn: Drawn;
}

/** A picture starts loading. */
export const pictureOpens = (quality: QualityLevel, resolution: RenderScale): OpenPicture => {
  const drawn: Drawn = { quality, resolution, loaded: 0, stage: "loading" };
  const mine = tab();
  let shown = 0;
  let timer: number | undefined;
  let left = false;
  const mark = () => {
    if (timer === undefined) return;
    change({ open: { ...drawn, tab: mine, seen: Date.now(), lasted: shown >= LASTED_MS } });
  };
  const away = () => {
    window.clearInterval(timer);
    timer = undefined;
    // Whatever ends the page from here on, it is not the picture.
    if (read<Memory>(PAGE_DEATHS_KEY).open?.tab === mine) change({ open: undefined });
  };
  const leave = () => {
    left = true;
    away();
  };
  const returned = () => {
    left = false;
    front();
  };
  const front = () => {
    // Leaving a page also changes whether it can be seen, and that is told last.
    if (document.hidden || left) return away();
    window.clearInterval(timer);
    timer = window.setInterval(() => {
      if (drawn.stage === "playing") shown += ALIVE_MS;
      mark();
      if (shown >= LASTED_MS && read<Memory>(PAGE_DEATHS_KEY).deaths) change({ deaths: 0 });
    }, ALIVE_MS);
    mark();
  };
  front();
  document.addEventListener("visibilitychange", front);
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", returned);
  return {
    drawn,
    update: (now) => {
      Object.assign(drawn, now);
      mark();
    },
    end: () => {
      document.removeEventListener("visibilitychange", front);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", returned);
      away();
    },
  };
};
