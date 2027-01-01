import { createVoiceLibrary } from "@gumlark/blipit-voices";

import { saved } from "./saved";

export const createClipLibrary = (baseUrl: string) => {
  const library = createVoiceLibrary(baseUrl, { saved: saved.has });
  // Walt mispronounced Verticopolis in this pregame take. Older offline lists can
  // still offer it. Use the writer's existing sponsor fallback until a new take arrives.
  void library.lost(`${baseUrl}6b6e6e494786.mp3`, true);
  return library;
};
