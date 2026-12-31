import { it } from "vitest";

import { expectInTheGlove } from "./inTheGlove.testHelper";

// A file for each of the two games, so that they run side by side.
it("every ball is in the glove when it is caught, game 15", () => expectInTheGlove(15, 1), 60_000);
