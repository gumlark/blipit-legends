import { expect, it } from "vitest";

import {
  sanitizeBroadcastSettings,
  settingsForPresentation,
  settingsPatchForPresentation,
} from "./settings";

it("keeps existing captions and follows device motion for old or invalid preferences", () => {
  for (const saved of [{}, { captionSize: 5, motion: "force" }]) {
    expect(sanitizeBroadcastSettings({ ...saved, captions: false })).toMatchObject({
      captions: false,
      captionSize: "standard",
      motion: "device",
    });
  }
});

it("keeps comfort changes across a temporary Radio field without changing TV or sound", () => {
  const saved = sanitizeBroadcastSettings({
    watching: "seat",
    muted: { booth: true },
    quality: "high",
  });
  const changes = { captionSize: "larger", motion: "reduce" } as const;
  const patch = settingsPatchForPresentation(saved, "field", changes);
  const restored = sanitizeBroadcastSettings({ ...saved, ...patch });
  expect(restored).toEqual({ ...saved, ...changes });
  expect(settingsForPresentation(restored, "field")).toMatchObject(changes);
});
