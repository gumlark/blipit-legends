import { createSavedVoices } from "@gumlark/blipit-voices";

import { isDeviceFull, keepInCache } from "@storage/deviceSpace";

import { BOOTH_CACHE } from "../../offline/cacheNames";

export const saved = createSavedVoices({
  cacheName: BOOTH_CACHE,
  isFull: isDeviceFull,
  put: (cache, url, response) => keepInCache(cache, url, response, "announcers"),
});
