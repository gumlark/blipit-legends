/** People who asked their browser to save data get the 2 MB of 3D only when they want it. */
export const savesData = (): boolean =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
