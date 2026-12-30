import { afterAll, beforeAll, vi } from "vitest";

import { describeOldDatabase } from "./describeOldDatabase";

// The newest recording finishes its league with games that are really played. When a newer one is
// added, move this there.
beforeAll(() => vi.stubEnv("REAL_GAMES", "1"));
afterAll(() => vi.unstubAllEnvs());

describeOldDatabase("2026-12-24-release");
