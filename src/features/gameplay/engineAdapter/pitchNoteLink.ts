const KEY = "blipit:pitch-notes";
// Existing opt-ins and bookmarked links only affect the card.
const PREVIOUS_KEY = "_newEngineTrial";

export const showsPitchNotes = (): boolean => {
  try {
    return (localStorage.getItem(KEY) ?? localStorage.getItem(PREVIOUS_KEY)) === "1";
  } catch {
    return false;
  }
};

/** ?pitchNotes=on shows the last pitch card until ?pitchNotes=off. */
export const followPitchNoteLink = (): void => {
  const url = new URL(window.location.href);
  const previous = url.searchParams.get("engine");
  const alias = previous === "new" ? "on" : previous === "today" ? "off" : null;
  const wanted = url.searchParams.get("pitchNotes") ?? alias;
  if (wanted !== "on" && wanted !== "off") return;
  try {
    if (wanted === "on") localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
    localStorage.removeItem(PREVIOUS_KEY);
  } catch {
    // No storage available. The game itself is unaffected.
  }
  url.searchParams.delete("pitchNotes");
  if (alias) url.searchParams.delete("engine");
  window.history.replaceState(window.history.state, "", url);
};
