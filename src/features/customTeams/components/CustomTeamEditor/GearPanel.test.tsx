import * as React from "react";

import { drawKit, type PlayerLook } from "@blipit/league";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { GearPanel } from "./GearPanel";

const look: PlayerLook = {
  face: "sports-male-02",
  tint: 1,
  beard: { goatee: 0, full: 0, scruff: 0 },
  height: 185,
  bulk: 0,
  softness: 0.2,
  ...drawKit("ann"),
};

it("offers both masks to a catcher, and shows him in the one that is picked", async () => {
  const onChange = vi.fn();
  render(
    <GearPanel look={{ ...look, catcherMask: "classic" }} catcherId="ann" onChange={onChange} />,
  );
  const masks = within(screen.getByRole("radiogroup", { name: "Catcher’s mask" }));
  await userEvent.click(masks.getByText("Hockey style"));
  expect(onChange).toHaveBeenCalledWith({ ...look, catcherMask: "hockey" }, "mask");
});

it("has no masks for anybody else", () => {
  render(<GearPanel look={look} onChange={vi.fn()} />);
  expect(screen.queryByRole("radiogroup", { name: "Catcher’s mask" })).toBeNull();
});
