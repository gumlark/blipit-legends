import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { askOldAddress } from "./oldAddress";
import { beforeCounting, noteTold, wasTold } from "./oldAddressTold";

vi.mock("./oldAddress", () => ({ askOldAddress: vi.fn() }));

const answers = (played: boolean | null) =>
  vi.mocked(askOldAddress).mockReturnValue({
    played: Promise.resolve(played),
    fetchCopy: vi.fn(),
    confirm: vi.fn(),
    close: vi.fn(),
  });
const at = (origin: string) => vi.stubGlobal("location", new URL(origin));

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("waits nowhere but on a new address that hasn't heard yet", () => {
  at("https://blipit.net");
  expect(beforeCounting()).toBeNull();
  at("https://legends.blipit.net");
  noteTold();
  expect(beforeCounting()).toBeNull();
  expect(askOldAddress).not.toHaveBeenCalled();
});

it("goes on once the old address has said what it has noted", async () => {
  at("https://legends.blipit.net");
  answers(true);
  vi.mocked(askOldAddress).mockImplementationOnce((...args) => {
    noteTold();
    return vi.mocked(askOldAddress)(...args);
  });
  expect(await beforeCounting()).toBe(true);
});

it.each([true, false, null])("stays held after only %s, and asks again", async (played) => {
  at("https://staging.legends.blipit.net");
  answers(played);
  expect(await beforeCounting()).toBe(false);
  expect(wasTold()).toBe(false);
});
