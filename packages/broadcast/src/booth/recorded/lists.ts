import { createVoiceLibrary } from "@gumlark/blipit-voices";

import { saved } from "./saved";

export const createClipLibrary = (baseUrl: string) =>
  createVoiceLibrary(baseUrl, { saved: saved.has });
