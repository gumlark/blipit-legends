import { afterAll, beforeAll, vi } from "vitest";

import { describeOldDatabase } from "./describeOldDatabase";

// The oldest recording, with players from before shirt numbers, and the newest finish their leagues
// with games that are really played.
beforeAll(() => vi.stubEnv("REAL_GAMES", "1"));
afterAll(() => vi.unstubAllEnvs());

describeOldDatabase("2026-12-22-before-numbers");
