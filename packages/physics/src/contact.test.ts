import type { Collider, TempContactManifold, World } from "@dimforge/rapier3d-compat";
import { describe, expect, it, vi } from "vitest";

import { pushOf } from "./contact";

const collider = (handle: number): Collider =>
  ({ handle }) satisfies Pick<Collider, "handle"> as Collider;

const contacts = (...impulses: number[]): TempContactManifold => {
  const manifold = {
    numContacts: () => impulses.length,
    contactImpulse: (i: number) => impulses[i]!,
  } satisfies Pick<TempContactManifold, "numContacts" | "contactImpulse">;
  return manifold as TempContactManifold;
};

describe("how hard two players hit", () => {
  it("adds every contact of this pair even when the solver lists them in reverse order", () => {
    const one = collider(2);
    const other = collider(5);
    const contactPair = vi.fn<World["contactPair"]>((a, b, report) => {
      if (a !== one || b !== other) return;
      report(contacts(0.5, 1.75), false);
      report(contacts(0.25), true);
    });
    const world: Pick<World, "contactPair"> = { contactPair };

    expect(pushOf(world as World, one, other)).toBe(2.5);
    expect(contactPair).toHaveBeenCalledOnce();
  });

  it("returns zero when no contact was reported for this pair", () => {
    const contactPair = vi.fn<World["contactPair"]>();
    const world: Pick<World, "contactPair"> = { contactPair };

    expect(pushOf(world as World, collider(3), collider(7))).toBe(0);
    expect(contactPair).toHaveBeenCalledOnce();
  });
});
