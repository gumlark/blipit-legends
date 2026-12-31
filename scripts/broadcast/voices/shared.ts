// Candidate for recorded/library.ts and recorded/engine.ts once the code package ships.
import {
  createRecordedVoice as createVoice,
  createSavedVoices,
  createVoiceLibrary,
  type VoiceLibrary,
} from "@gumlark/blipit-voices";

import { isDeviceFull, keepInCache } from "@storage/deviceSpace";

import type { RecordedVoice } from "../../../packages/broadcast/src/booth/recorded/engine";
import { PRIORITY } from "../../../packages/broadcast/src/booth/writer/context";
import { BOOTH_CACHE } from "../../../packages/broadcast/src/offline/cacheNames";

export { keyOf, sentencesOf } from "@gumlark/blipit-voices";

const saved = createSavedVoices({
  cacheName: BOOTH_CACHE,
  isFull: isDeviceFull,
  put: (cache, url, response) => keepInCache(cache, url, response, "announcers"),
});

export const createClipLibrary = (baseUrl: string) =>
  createVoiceLibrary(baseUrl, { saved: saved.has });

export function createRecordedVoice(
  library: VoiceLibrary,
  output: () => AudioNode | null,
  options?: { keep?: boolean },
): RecordedVoice {
  const voice = createVoice(library, saved, output, options);
  return {
    ...voice,
    has: (line) => Boolean(line.clips?.length),
    prepare: (line) => voice.prepare({ clips: line.clips ?? [] }),
    speak: (line, signal) =>
      voice.speak(
        {
          clips: line.clips ?? [],
          within: line.within ?? (line.priority >= PRIORITY.call ? 900 : 2200),
        },
        signal,
      ),
    // The mixer already applies the selected level.
    setVolume: (level) => voice.setVolume(level > 0 ? 1 : 0),
  };
}
