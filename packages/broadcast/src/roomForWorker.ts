import { isTouch } from "./isTouch";

/**
 * Whether one more worker with a physics of its own, about 100 MB, fits on this device. `least` is
 * the memory it should have, in GB. Safari and Firefox don't tell, and Safari closes a page on a
 * phone that takes too much. So there a phone or tablet goes without, until somebody has measured it.
 */
export const hasRoomForWorker = (least: number): boolean => {
  if (typeof Worker === "undefined") return false;
  const { hardwareConcurrency: cores = 1, deviceMemory: gigabytes } = navigator as Navigator & {
    deviceMemory?: number;
  };
  return cores > 2 && (gigabytes === undefined ? !isTouch() : gigabytes >= least);
};
