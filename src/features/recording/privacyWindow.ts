/** Whether the Privacy window is open. Its link, the first question and `#privacy` all open it. */
const HASH = "#privacy";

let isOpen = false;
const listeners = new Set<() => void>();
const set = (next: boolean): void => {
  isOpen = next;
  for (const listener of listeners) listener();
};

const openFromAddress = (): void => {
  if (window.location.hash === HASH) set(true);
};

export const privacyIsOpen = (): boolean => isOpen;
export const openPrivacy = (): void => set(true);

export const closePrivacy = (): void => {
  const { hash, pathname, search } = window.location;
  // A reload must not open it again. The router's own note about this page stays.
  if (hash === HASH) window.history.replaceState(window.history.state, "", pathname + search);
  set(false);
};

export const onPrivacy = (listener: () => void): (() => void) => {
  listeners.add(listener);
  window.addEventListener("hashchange", openFromAddress);
  openFromAddress();
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", openFromAddress);
    isOpen = false;
  };
};
