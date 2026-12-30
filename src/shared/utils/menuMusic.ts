/** Whether somebody plays on a page of the menu, where its music would cover what they listen for. */
let isHeld = false;
const listeners = new Set<() => void>();

export const holdMenuMusic = (hold: boolean): void => {
  isHeld = hold;
  for (const notify of listeners) notify();
};

export const isMenuMusicHeld = (): boolean => isHeld;

export const subscribeToMenuMusic = (notify: () => void): (() => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};
