import * as React from "react";

import { askOldAddress } from "@shared/utils/oldAddress";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ASK_OLD_AFTER } from "@storage/progressReminder";

import OldAddressNotice from "./OldAddressNotice";

vi.mock("@shared/utils/oldAddress", () => ({ askOldAddress: vi.fn() }));

const DAY = 24 * 60 * 60 * 1000;
const close = vi.fn();
const answers = (played: boolean | null) =>
  vi.mocked(askOldAddress).mockReturnValue({
    played: Promise.resolve(played),
    fetchCopy: vi.fn(),
    confirm: vi.fn(),
    close,
  });
const open = async (origin: string) => {
  vi.stubGlobal("location", new URL(origin));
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
