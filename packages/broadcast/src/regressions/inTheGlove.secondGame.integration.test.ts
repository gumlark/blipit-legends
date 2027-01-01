import { it } from "vitest";

import { expectInTheGlove } from "./inTheGlove.testHelper";

// The other game is in inTheGlove.integration.test.ts.
it("every ball is in the glove when it is caught, game 17", () => expectInTheGlove(17, 1), 60_000);
