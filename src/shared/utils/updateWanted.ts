/**
 * Set when something can't go on without the new version of the app, such as 3D whose files were
 * replaced online. `RootLayout` then opens the update notice as soon as the new version is ready.
 */
let wanted = false;
const listeners = new Set<() => void>();

export const wantUpdate = (next: boolean): void => {
  wanted = next;
  for (const notify of listeners) notify();
};

export const isUpdateWanted = (): boolean => wanted;

export const subscribeToUpdateWanted = (notify: () => void): (() => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};
