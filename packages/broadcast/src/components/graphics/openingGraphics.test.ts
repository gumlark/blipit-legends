import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import type { CareerBook } from "./careerBook";
import { pregameGraphic } from "./openingGraphics";

const careers: CareerBook = { batters: {}, pitchers: {} };

const titleWith = (change: Partial<State>) =>
  pregameGraphic({ ...makeMatchupState(), ...change }, { board: { kind: "title" }, careers });

describe("the opening title", () => {
  it("shows the weather in short, and says all of it to a screen reader", () => {
    const { board, detail } = titleWith({
      weather: { temperatureF: 98, windMph: 15, windTowardDeg: 20, wetness: 0.5 },
      timeOfDay: "night",
    });
    expect(board).toMatchObject({
      weather: ["98°", "strong wind out to right-center", "damp field"],
    });
    expect(detail).toContain(
      "Night game. Hot, 98 degrees, strong wind blowing out to right-center. The field is damp. Starting pitchers",
    );
  });

  it("has room for the whole wind on a dry field", () => {
    const weather = { temperatureF: 72, windMph: 9, windTowardDeg: 180 };
    expect(titleWith({ weather }).board).toMatchObject({ weather: ["72°", "wind blowing in"] });
  });

  it("leaves the weather out for a save from before games had any", () => {
    const { board, detail } = titleWith({ weather: null });
    expect(board).toMatchObject({ weather: [] });
    expect(detail).toMatch(/\. Starting pitchers$/);
  });
});
