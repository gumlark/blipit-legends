/** Drops what the team editor keeps, also what it was about to write. */
export const clearDrafts = (): void => {
  window.dispatchEvent(new Event("pagehide"));
  sessionStorage.clear();
  for (const key of Object.keys(localStorage))
    if (key.startsWith("teamDraft:")) localStorage.removeItem(key);
};
