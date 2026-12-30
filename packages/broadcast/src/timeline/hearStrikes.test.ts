import { type BallPath, catcherBody, pitcherBody } from "@blipit/engine";
import type { SoundId } from "@blipit/scene3d/timeline/types";
import { expect, it, vi } from "vitest";

import { hearStrikes } from "./hearStrikes";
import type { ScriptDraft } from "./scriptDraft";

const soundOf = ({ id, kind }: { id: string; kind: string }): SoundId | undefined => {
  const sound = vi.fn();
  const path = { points: [[12, 1, 1, 1]], strikes: [{ tick: 10, id, kind }] };
  hearStrikes({ sound } as unknown as ScriptDraft, path as unknown as BallPath, 2);
  return sound.mock.calls[0]?.[1];
};

it("gives everything a pitcher and a catcher wear its own sound", () => {
  const things = [...catcherBody(), ...pitcherBody({ throws: "R" })];
  const worn = catcherBody().filter(({ kind }) => kind === "gear");
  const [shins, chest] = [true, false].map((isShin) =>
    worn.filter(({ id }) => id.includes(":shin") === isShin),
  );
  expect(shins!.map(soundOf)).toEqual(["shin", "shin"]);
  expect(new Set(chest!.map(soundOf))).toEqual(new Set(["chest"]));
  // A mask is heard where the catcher feels it.
  expect(soundOf({ id: "catcher:mask", kind: "mask" })).toBeUndefined();
  expect(soundOf({ id: "batter:helmet", kind: "helmet" })).toBe("helmet");
  for (const thing of things.filter(({ kind }) => kind === "body"))
    expect(soundOf(thing)).toBe("body");
});
