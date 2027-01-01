import type { Mesh } from "three";
import { expect, it, vi } from "vitest";

import { seatNodes } from "./crowd/spectatorNodes";
import { designFor } from "./design";
import { createSeats } from "./seats";

it("uses the same instanced seat transforms and releases the trial material once", () => {
  const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };
  const material = seatNodes();
  const disposed = vi.fn();
  material.addEventListener("dispose", disposed);
  const seats = createSeats(designFor("x", home), "medium", 0.62, material);
  for (const child of seats.group.children) {
    expect((child as Mesh).material).toBe(material);
    expect((child as Mesh).geometry.getAttribute("place").itemSize).toBe(4);
  }
  seats.dispose();
  expect(disposed).toHaveBeenCalledTimes(1);
});
