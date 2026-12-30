import * as React from "react";

import { drawKit, type PlayerLook } from "@blipit/league";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { HairPanel } from "./HairPanel";

const NOBODY = { goatee: 0, full: 0, scruff: 0 };
const look: PlayerLook = {
  face: "sports-male-02",
  tint: 1,
  beard: NOBODY,
  height: 185,
  bulk: 0,
  softness: 0.2,
  ...drawKit("ann"),
};

it("offers a beard color to everybody who has a beard, drawn, photographed or chosen", () => {
  const { rerender } = render(<HairPanel look={look} onChange={vi.fn()} />);
  const colors = () => screen.queryByRole("group", { name: "Beard color" });
  expect(colors()).toBeNull();
  for (const bearded of [
    { ...look, beard: { ...NOBODY, goatee: 0.8 } },
    { ...look, face: "police-male-07" },
    { ...look, features: { beard: "short" } },
  ] as PlayerLook[]) {
    rerender(<HairPanel look={bearded} onChange={vi.fn()} />);
    expect(colors()).not.toBeNull();
    const shaved = { ...bearded, features: { beard: "shaved" } } as PlayerLook;
    rerender(<HairPanel look={shaved} onChange={vi.fn()} />);
    expect(colors()).toBeNull();
  }
});
