/**
 * Whether one more worker with a physics of its own, about 100 MB, fits on this device. `least` is
 * the memory it should have, in GB. Only a device that says it is too small goes without: Safari
 * and Firefox don't tell the memory, and a phone is treated the same whoever made it.
 */
export const hasRoomForWorker = (least: number): boolean => {
  if (typeof Worker === "undefined") return false;
  const { hardwareConcurrency: cores = 1, deviceMemory: gigabytes = least } =
    navigator as Navigator & { deviceMemory?: number };
  return cores > 2 && gigabytes >= least;
};
