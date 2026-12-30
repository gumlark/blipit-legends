let outdated = false;

/** `fetchCode` tells, from the list of files that is online. */
export const setPageOutdated = (next: boolean): void => {
  outdated = next;
};

/**
 * Whether the site has moved on to a newer build than this page. The app saved on the device starts
 * first, so after a release most returning players are there. Its 3D files are gone from the site.
 */
export const isPageOutdated = (): boolean => outdated;
