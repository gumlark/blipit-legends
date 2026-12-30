/**
 * In localStorage from just before the first deletion of "Erase everything" until its very last
 * step. While it is there, part of the player's data may be gone, so the game must not open what
 * is left, nor say that nothing was deleted. It belongs to this device: never put it in a backup.
 */
const ERASE_MARK = "ballgame:eraseUnfinished";

/** The code of the error that keeps the database closed meanwhile. */
export const ERASE_UNFINISHED_CODE = "ERASE_UNFINISHED";

const sizeOf = (key: string): number => key.length + (localStorage.getItem(key)?.length ?? 0);

export const isEraseUnfinished = (): boolean => {
  try {
    return localStorage.getItem(ERASE_MARK) !== null;
  } catch {
    return false; // Nothing can be erased either in a browser that blocks it.
  }
};

/** Its message is shown on the page for backups. */
export const eraseUnfinishedError = (): Error =>
  Object.assign(
    new Error("Erasing your data isn't finished. Open the game and finish that first."),
    {
      code: ERASE_UNFINISHED_CODE,
    },
  );

/**
 * Throws, with nothing deleted, when the mark can't be stored. When there is no room left for it,
 * it takes the place of one of `expendable`, the keys that are about to be erased anyway.
 */
export const markEraseStarted = (expendable: readonly string[]): void => {
  try {
    localStorage.setItem(ERASE_MARK, "1");
  } catch (error) {
    const longest = [...expendable].sort((a, b) => sizeOf(b) - sizeOf(a))[0];
    const value = longest && localStorage.getItem(longest);
    if (!value) throw error;
    localStorage.removeItem(longest);
    try {
      localStorage.setItem(ERASE_MARK, "1");
    } catch (stillFull) {
      localStorage.setItem(longest, value);
      throw stillFull;
    }
  }
  if (!isEraseUnfinished()) throw new Error("Could not note that erasing has started.");
};

export const markEraseFinished = (): void => {
  localStorage.removeItem(ERASE_MARK);
  if (isEraseUnfinished()) throw new Error("Could not note that erasing has finished.");
};
