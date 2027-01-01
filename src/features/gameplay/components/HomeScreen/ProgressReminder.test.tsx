import { progressDestination } from "@feat/gameplay/utils/progressReminder";
import { theme } from "@shared/theme";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { REMIND_AFTER, remindLater, VERIFIED_DESTINATION } from "@storage/progressReminder";

import ProgressReminder from "./ProgressReminder";

vi.mock("@feat/gameplay/utils/progressReminder", () => ({ progressDestination: vi.fn() }));
vi.mock("@storage/progressReminder", () => ({
  REMIND_AFTER: "remind",
  VERIFIED_DESTINATION: "verified",
  CAPTURED_AT: "captured",
  remindLater: vi.fn(),
}));

const TO = "https://staging.legends.blipit.net";
const NAME = "Copy your progress to staging.legends.blipit.net";
const onDismiss = vi.fn();

beforeEach(() => vi.mocked(progressDestination).mockReset().mockResolvedValue(TO));
afterEach(() => void vi.clearAllMocks());

const show = async () => {
  const shown = render(
    <ThemeProvider theme={theme}>
      <ProgressReminder onDismiss={onDismiss} />
    </ThemeProvider>,
  );
  await act(async () => {});
  return shown;
};
const notice = () => screen.queryByRole("region", { name: NAME });

it("offers a link in the same tab, and says what stays and what won't sync", async () => {
  const open = vi.spyOn(window, "open");
  await show();
  expect(progressDestination).toHaveBeenCalledExactlyOnceWith(window.location.origin);
  expect(notice()).toHaveTextContent("Your original stays here. Future changes won’t sync.");
  expect(notice()).toHaveTextContent("Settings");
  const review = screen.getByRole("link", { name: "Review copy options" });
  expect(review).toHaveAttribute("href", "/recover/");
  expect(review).not.toHaveAttribute("target");
  expect(document.body).toHaveFocus();
  expect(open).not.toHaveBeenCalled();
  open.mockRestore();
});

it("shows nothing when there is nothing to copy", async () => {
  vi.mocked(progressDestination).mockResolvedValue(null);
  const { container } = await show();
  expect(container).toBeEmptyDOMElement();
});

it("is put off by keyboard, and tells the page so", async () => {
  const user = userEvent.setup();
  await show();
  await user.tab();
  expect(screen.getByRole("link", { name: "Review copy options" })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole("button", { name: "Remind me in 30 days" })).toHaveFocus();
  expect(remindLater).not.toHaveBeenCalled();
  await user.keyboard("{Enter}");
  expect(remindLater).toHaveBeenCalledOnce();
  expect(onDismiss).toHaveBeenCalledOnce();
  expect(notice()).toBeNull();
});

it.each([
  ["on Back from recovery", () => Object.assign(new Event("pageshow"), { persisted: true }), true],
  ["when the page is opened anew", () => new Event("pageshow"), false],
  [
    "after a copy in another tab",
    () => new StorageEvent("storage", { key: VERIFIED_DESTINATION }),
    true,
  ],
  ["when another tab puts it off", () => new StorageEvent("storage", { key: REMIND_AFTER }), true],
  ["after any other change", () => new StorageEvent("storage", { key: "musicVolume" }), false],
])("looks again %s: %#", async (_, event, isAsked) => {
  await show();
  vi.mocked(progressDestination).mockResolvedValue(null);
  await act(async () => void fireEvent(window, event()));
  expect(progressDestination).toHaveBeenCalledTimes(isAsked ? 2 : 1);
  expect(notice() === null).toBe(isAsked);
});

it("goes by the latest answer, whichever comes last", async () => {
  let answerFirst = (_: string | null) => {};
  vi.mocked(progressDestination)
    .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
    .mockResolvedValueOnce(null);
  await show();
  await act(
    async () => void fireEvent(window, Object.assign(new Event("pageshow"), { persisted: true })),
  );
  await act(async () => answerFirst(TO));
  expect(notice()).toBeNull();
});
