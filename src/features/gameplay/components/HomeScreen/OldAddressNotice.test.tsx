import * as React from "react";

import { askOldAddress } from "@shared/utils/oldAddress";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ASK_OLD_AFTER } from "@storage/progressReminder";

import { hasPlayed } from "../../../../recover/hasPlayed";
import OldAddressNotice from "./OldAddressNotice";

vi.mock("@shared/utils/oldAddress", () => ({
  APART: "apart",
  askOldAddress: vi.fn(),
  FIRST_VISIT: "#first-visit",
}));
vi.mock("../../../../recover/hasPlayed", () => ({ hasPlayed: vi.fn(async () => true) }));

const DAY = 24 * 60 * 60 * 1000;
const close = vi.fn();
const answers = (played: boolean | "apart" | null) =>
  vi.mocked(askOldAddress).mockReturnValue({
    played: Promise.resolve(played),
    fetchCopy: vi.fn(),
    confirm: vi.fn(),
    close,
  });
const replace = vi.fn();
const open = async (origin: string) => {
  vi.stubGlobal("location", Object.assign(new URL(origin), { replace }));
  const onDismiss = vi.fn();
  render(<OldAddressNotice onDismiss={onDismiss} />);
  await act(() => vi.advanceTimersByTimeAsync(3000));
  return onDismiss;
};
const waits = () => (Number(localStorage.getItem(ASK_OLD_AFTER)) - Date.now()) / DAY;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("never asks on the old address or elsewhere", async () => {
  answers(true);
  await open("https://blipit.net");
  await open("https://dynasty.blipit.net");
  expect(askOldAddress).not.toHaveBeenCalled();
});

it("offers the games it finds, and can wait 30 days", async () => {
  answers(true);
  const onDismiss = await open("https://legends.blipit.net");
  expect(screen.getByRole("heading")).toHaveTextContent("You have games on blipit.net");
  expect(screen.getByRole("link")).toHaveAttribute("href", "/recover/#bring");
  expect(close).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button"));
  expect(screen.queryByRole("heading")).toBeNull();
  expect(onDismiss).toHaveBeenCalled();
  expect(waits()).toBeCloseTo(30, 1);
});

it.each([
  [false, 7],
  [null, 1],
])("after the answer %s it asks again in %i days", async (played, days) => {
  answers(played);
  await open("https://legends.blipit.net");
  expect(screen.queryByRole("heading")).toBeNull();
  expect(waits()).toBeCloseTo(days, 1);
  await open("https://legends.blipit.net");
  expect(askOldAddress).toHaveBeenCalledTimes(1);
});

it("sends a first visit with nothing played here to copy the games, once only", async () => {
  vi.mocked(hasPlayed).mockResolvedValueOnce(false);
  answers(true);
  await open("https://legends.blipit.net");
  expect(replace).toHaveBeenCalledWith("/recover/#first-visit");
  expect(screen.queryByRole("heading")).toBeNull();

  // The copy didn't work out: from then on the player is asked, never sent away.
  cleanup();
  localStorage.removeItem(ASK_OLD_AFTER);
  vi.mocked(hasPlayed).mockResolvedValueOnce(false);
  await open("https://legends.blipit.net");
  expect(replace).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("heading")).toHaveTextContent("You have games on blipit.net");
});

it("sends the player to the old address where the games can't be seen from here", async () => {
  answers("apart");
  await open("https://legends.blipit.net");
  expect(screen.getByRole("heading")).toHaveTextContent("Played on blipit.net?");
  expect(screen.getByRole("link")).toHaveAttribute("href", "https://blipit.net/recover/");
  expect(replace).not.toHaveBeenCalled();
});
