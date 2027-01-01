import type { SlideTrack } from "@blipit/engine";
import { SECOND } from "@blipit/scene3d/field/geometry";
import { expect, it } from "vitest";

import { slideStops } from "./slideStops";

const second: SlideTrack = {
  runner: "A1",
  bag: 2,
  way: 1,
  start: 145,
  contact: 160.5,
  kind: "head",
  points: [
    [161, 20, -3859],
    [175, -10, -3889],
  ],
};
const third: SlideTrack = {
  ...second,
  bag: 3,
  start: 395,
  contact: 410,
  points: [[410, -1900, -1950]],
};

it("splits a run at each earlier slide and keeps the wait for a loose throw", () => {
  const stops = slideStops(
    [{ ...second, runner: "A2" }, second, third],
    "A1",
    3,
    [
      { t: 13, at: SECOND },
      { t: 13.1, at: [-0.2, -38.6] },
    ],
    9,
  );
  expect(stops).toEqual([
    { slide: second, bag: 1, arrive: expect.closeTo(12.21, 8), leave: 13 },
    { slide: third, bag: 2, arrive: expect.closeTo(17.2, 8), leave: expect.closeTo(17.22, 8) },
  ]);
});

it.each([
  { waits: true, leave: 3.7 },
  { waits: false, leave: 3.52 },
])("keeps the first departure when he returns to second (waits: $waits)", ({ waits, leave }) => {
  const stops = slideStops(
    [second],
    "A1",
    2,
    [
      { t: 3.5, at: [-0.2, -38.6] },
      ...(waits
        ? [
            { t: 3.6, at: SECOND },
            { t: 3.7, at: SECOND },
          ]
        : []),
      { t: 3.8, at: [-0.2, -38.6] },
      { t: 4.5, at: SECOND },
      { t: 5, at: [-1, -37.8] },
    ],
    0,
  );
  expect(stops).toEqual([{ slide: second, bag: 1, arrive: 3.21, leave }]);
});

it("waits through a retouch and leaves the final slide to the last leg", () => {
  const back = {
    ...second,
    lost: 169,
    retouch: 183.5,
    points: [[184, 0, -3880]],
  } satisfies SlideTrack;
  const stops = slideStops([back, third], "A1", 2, [], 0);
  expect(stops).toEqual([{ slide: back, bag: 1, arrive: 3.21, leave: 3.7 }]);
});

it("keeps a direct run when there is no earlier contact", () => {
  expect(slideStops(undefined, "A1", 2, [], 0)).toEqual([]);
  expect(slideStops([{ ...second, contact: undefined }, third], "A1", 2, [], 0)).toEqual([]);
});
