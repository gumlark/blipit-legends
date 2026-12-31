import { DEFAULT_BROADCAST_SETTINGS as defaults } from "@blipit/broadcast/components/settings";
import { expect, it } from "vitest";

import { separateMusic } from "./stadiumMusic";

it("keeps the original stadium loudness once, independent of subsequent menu edits", () => {
  const patch = separateMusic(defaults, 0.5, 1);
  expect(patch?.volumes).toEqual({ ...defaults.volumes, music: 0.3 });
  expect(separateMusic({ ...defaults, ...patch }, 0, 0.5)).toBeNull();
});
it("preserves an old master mute and the stadium level to restore", () => {
  const patch = separateMusic(defaults, 0, 0.5);
  expect(patch?.muted).toEqual({ ...defaults.muted, music: true });
  expect(patch?.volumes?.music).toBe(0.3);
  expect(
    separateMusic({ ...defaults, muted: { ...defaults.muted, music: true } }, 0.5, 1)?.muted?.music,
  ).toBe(true);
});
