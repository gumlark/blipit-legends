import type { EditorState } from "./editorState";
import type { EditorPart } from "./useEditorPlace";

/** A team that was being edited when its page went away. */
export type KeptDraft = {
  teamId: string;
  /** Of the saved team, so that a draft of an older version isn't brought back. */
  savedAt?: string;
  /** The part of the editor that was open. */
  part?: EditorPart;
  state: EditorState;
};

/**
 * Drafts outlive updates of the app. Raise this when the editor can't open the `EditorState` of an
 * earlier version any more, so that such a draft is left alone instead of breaking the page. The
 * next draft takes its place.
 */
const VERSION = 1;

/** How long changes are collected before they are written, so that a slider stays quick. */
const WRITE_MS = 500;

/** How many random rosters from before can still be brought back later. They would fill the device. */
const KEPT_ROSTERS = 2;

const PREFIX = "teamDraft:";
const keyOf = (editedId: string | undefined) => `${PREFIX}${editedId ?? "new"}`;

type Place = "device" | "tab";
/** Throws where the browser blocks storage. */
const storageOf = (place: Place) => (place === "device" ? localStorage : sessionStorage);

const read = (place: Place, key: string): string | null => {
  try {
    return storageOf(place).getItem(key);
  } catch {
    return null;
  }
};
const remove = (place: Place, key: string): void => {
  try {
    storageOf(place).removeItem(key);
  } catch {
    // Storage is blocked, so nothing was kept either.
  }
};
const write = (place: Place, key: string, text: string): boolean => {
  try {
    storageOf(place).setItem(key, text);
    return true;
  } catch {
    return false;
  }
};

const isAbout = (text: string | null, teamId: string): boolean =>
  text !== null && text.includes(`"teamId":${JSON.stringify(teamId)}`);

const parse = (text: string | null): KeptDraft | null => {
  try {
    const draft = JSON.parse(text ?? "null");
    const lists = [draft?.state?.lineup, draft?.state?.bench, draft?.state?.pitchers];
    const isWhole = Boolean(draft?.teamId) && lists.every(Array.isArray);
    // Drafts had no version at first.
    return isWhole && (draft.version ?? VERSION) === VERSION ? draft : null;
  } catch {
    return null;
  }
};

type Options = {
  /** False while another tab has the same draft open. Then this one keeps to itself. */
  onDevice?: boolean;
};
type Waiting = { draft: KeptDraft; onDevice: boolean };
const waiting = new Map<string, Waiting>();
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Drafts of this tab that were begun while another tab had the device. Once that tab is closed its
 * changes are still on the device, and this one must not write over them or throw them away.
 */
const begunApart = new Set<string>();
const isApart = (key: string): boolean => {
  if (read("tab", key)?.includes('"isApart":true')) begunApart.add(key);
  return begunApart.has(key);
};

const isDeviceFree = (key: string, { teamId, savedAt }: KeptDraft): boolean => {
  const text = read("device", key);
  const there = parse(text);
  // Nobody can open it any more, and left there it would keep every later draft off the device.
  if (!there) return true;
  // Another new team that isn't saved either keeps its place.
  if (!isAbout(text, teamId)) return false;
  // Changes to an older version of the team can't be brought back.
  return !isApart(key) || there.savedAt !== savedAt;
};

const writeOut = (key: string, { draft, onDevice }: Waiting): void => {
  if (!onDevice) begunApart.add(key);
  const isFree = onDevice && isDeviceFree(key, draft);
  const text = JSON.stringify({
    version: VERSION,
    ...draft,
    state: {
      ...draft.state,
      replacedRosters: draft.state.replacedRosters?.slice(-KEPT_ROSTERS),
      error: "",
    },
    isApart: !isFree && isApart(key),
  });
  if (isFree && write("device", key, text)) {
    remove("tab", key);
    begunApart.delete(key);
  }
  // The device is full or not ours, so the draft lives as long as the tab does.
  else if (!write("tab", key, text)) remove("tab", key);
};

/** Writes the changes that are still being collected. */
export const writeDrafts = (): void => {
  clearTimeout(timer);
  timer = undefined;
  waiting.forEach((one, key) => writeOut(key, one));
  waiting.clear();
};

// A phone can close the app at any moment after it is left, without telling it again.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", writeDrafts);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") writeDrafts();
  });
}

/** Throws a draft away, wherever it is kept. Pass no `editedId` for a new team. */
export const forgetDraft = (
  editedId: string | undefined,
  teamId: string | undefined = editedId,
  {
    onDevice = true,
    isTeamGone = false,
  }: Options & {
    /** The team itself was deleted, so changes from another tab go too. */
    isTeamGone?: boolean;
  } = {},
): void => {
  const key = keyOf(editedId);
  const isOurs = isTeamGone || (onDevice && !isApart(key));
  waiting.delete(key);
  remove("tab", key);
  if (isOurs && teamId && isAbout(read("device", key), teamId)) remove("device", key);
};

/**
 * Keeps unsaved work on the device, so that a reload, the browser's back button or an app that is
 * closed doesn't lose it. It isn't in the database, so nothing takes it for a team.
 */
export const keepDraft = (
  editedId: string | undefined,
  draft: KeptDraft,
  { onDevice = true }: Options = {},
): void => {
  waiting.set(keyOf(editedId), { draft, onDevice });
  timer ??= setTimeout(writeDrafts, WRITE_MS);
};

const find = (editedId: string | undefined, { onDevice = true }: Options): KeptDraft | null => {
  const key = keyOf(editedId);
  const ofThisTab = waiting.get(key)?.draft ?? parse(read("tab", key));
  if (ofThisTab || !onDevice) return ofThisTab;
  // From here on, this tab goes on with the draft on the device.
  begunApart.delete(key);
  return parse(read("device", key));
};

export const readDraft = (
  editedId: string | undefined,
  savedAt: string | undefined,
  options: Options = {},
): KeptDraft | null => {
  const draft = find(editedId, options);
  return draft?.savedAt === savedAt ? draft : null;
};

/** Whether changes were left behind by a team that was saved again since, so they don't fit it. */
export const hasOutdatedDraft = (
  editedId: string | undefined,
  savedAt: string | undefined,
  options: Options = {},
): boolean => {
  const draft = find(editedId, options);
  return draft !== null && draft.savedAt !== savedAt;
};
