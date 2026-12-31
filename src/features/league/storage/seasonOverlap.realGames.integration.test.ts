/** The seasons of `seasonOverlap.integration.test.ts`, with games that are really played. */
import "./seasonOverlap.integration.test";

import { afterAll, beforeAll, vi } from "vitest";

beforeAll(() => vi.stubEnv("REAL_GAMES", "1"));
afterAll(() => vi.unstubAllEnvs());
