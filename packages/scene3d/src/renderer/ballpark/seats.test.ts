import type { InstancedBufferAttribute, InstancedBufferGeometry, Mesh } from "three";
import { PerspectiveCamera } from "three";
import { expect, it, vi } from "vitest";

import { designFor } from "./design";
import { createSeats } from "./seats";
import * as visibility from "./visibility";

it("uses the same instanced seat transforms and releases the trial material once", async () => {
  const { seatNodes } = await import("./crowd/spectatorNodes");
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

it.each(["low", "medium"] as const)(
  "refreshes %s seats only when the drawn detail changes",
  (quality) => {
    const camera = new PerspectiveCamera();
    const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };
    const section = { id: 0, distance: 20, pixels: 69 };
    const view = vi.spyOn(visibility, "createView").mockReturnValue({ sections: () => [section] });
    const seats = createSeats(designFor("x", home), quality);
    try {
      seats.update(camera);
      const far = (seats.group.children[1] as Mesh<InstancedBufferGeometry>).geometry;
      const place = far.getAttribute("place") as InstancedBufferAttribute;
      const count = far.instanceCount;
      const version = place.version;
      expect(count).toBeGreaterThan(0);
      section.pixels = 71;
      seats.update(camera);
      expect(far.instanceCount).toBe(quality === "low" ? count : 0);
      expect(place.version).toBe(quality === "low" ? version : version + 1);
      const afterZoom = place.version;
      section.id = 1;
      seats.update(camera);
      expect(place.version).toBeGreaterThan(afterZoom);
    } finally {
      seats.dispose();
      view.mockRestore();
    }
  },
);
