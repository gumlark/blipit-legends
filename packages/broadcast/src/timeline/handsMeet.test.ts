import { ballPoint } from "@blipit/scene3d/motion/reach";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import { beforeEach, expect, it, vi } from "vitest";

import { ActorDraft } from "./actorDraft";

vi.mock("@blipit/scene3d/timeline/sampling", async (importActual) => ({
  ...(await importActual<typeof import("@blipit/scene3d/timeline/sampling")>()),
  sampleActor: vi.fn(),
}));
vi.mock("@blipit/scene3d/motion/reach", async (importActual) => ({
  ...(await importActual<typeof import("@blipit/scene3d/motion/reach")>()),
  ballPoint: vi.fn(),
}));

const FRAME = 1 / 60;
const fielder = new ActorDraft(
  {
    role: "SS",
    team: 0,
    playerId: "p",
    side: "R",
    at: [0, 0],
    yaw: 0,
    equipment: { glove: "field", head: "cap" },
    idle: "stand",
  },
  { height: 1, heavy: 0, lean: 0, power: 0 },
);

/** Metres from the glove to the other hand at a moment. */
let metresAt: (t: number) => number;
beforeEach(() => {
  let now = 0;
  vi.mocked(sampleActor).mockImplementation((_, t) => {
    now = t;
    return {} as ReturnType<typeof sampleActor>;
  });
  vi.mocked(ballPoint).mockImplementation((_, hand) => [
    0,
    hand === "glove" ? 0 : metresAt(now),
    0,
  ]);
});

it("is when the hands part, not the first moment they are together", () => {
  // Together from 1 to 2, and then the throwing arm opens.
  metresAt = (t) => (t < 1 ? 1 - t + 0.02 : t < 2 ? 0.02 : 0.02 + (t - 2) * 3);
  const meets = fielder.handsMeet(0, 2.5);
  expect(meets).toBeGreaterThan(2 - 2 * FRAME);
  expect(meets).toBeLessThan(2 + 2 * FRAME);
});

it("doesn't take the drift of hands that are held together for a parting", () => {
  // 5 mm closer in a second: far less than a hair in a sixtieth of one.
  metresAt = (t) => (t < 2 ? 0.02 + t * 0.005 : 0.03 + (t - 2) * 3);
  expect(Math.abs(fielder.handsMeet(0, 2.5) - 2)).toBeLessThan(2 * FRAME);
});

it("is when they are closest if they never quite touch", () => {
  metresAt = (t) => 0.3 + Math.abs(t - 1.2);
  expect(Math.abs(fielder.handsMeet(0, 2.5) - 1.2)).toBeLessThan(2 * FRAME);
});

it("isn't fooled by hands that come near each other before `from`", () => {
  metresAt = (t) => Math.abs(t - 0.5);
  expect(fielder.handsMeet(1, 2)).toBeLessThan(1 + 2 * FRAME);
  expect(fielder.handsMeet(1, 2)).toBeGreaterThanOrEqual(1);
});
