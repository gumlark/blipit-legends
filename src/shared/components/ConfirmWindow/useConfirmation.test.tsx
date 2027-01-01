import * as React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { type AskConfirmation, useConfirmation } from "./useConfirmation";

const question = {
  title: "Replace this game?",
  message: "The previous save will be deleted.",
  confirmLabel: "Replace save",
};

function mount() {
  let ask!: AskConfirmation;
  function Questions() {
    const request = useConfirmation();
    ask = request.ask;
    return (
      <>
        <button type="button">Save</button>
        {request.confirmation}
      </>
    );
  }
  const view = render(
    <React.StrictMode>
      <Questions />
    </React.StrictMode>,
  );
  const opener = screen.getByRole("button", { name: "Save" });
  opener.focus();
  return { ask, opener, ...view };
}

describe("useConfirmation", () => {
  it("explains the consequence, starts on Cancel and declines on Escape", async () => {
    const { ask, opener } = mount();
    let answer!: Promise<boolean>;
    act(() => {
      answer = ask(question);
    });
    const dialog = screen.getByRole("alertdialog", { name: question.title });
    expect(dialog).toHaveAccessibleDescription(question.message);
    const [cancel, replace] = within(dialog).getAllByRole("button");
    expect(cancel).toHaveFocus();
    expect(cancel).toHaveAccessibleName("Cancel");
    expect(replace).toHaveAccessibleName(question.confirmLabel);
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("keeps the first question and declines overlapping and abandoned requests", async () => {
    const { ask, unmount } = mount();
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = ask(question);
      second = ask({ ...question, title: "Another game?" });
    });
    await expect(second).resolves.toBe(false);
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName(question.title);
    unmount();
    await expect(first).resolves.toBe(false);
    await expect(ask(question)).resolves.toBe(false);
  });

  it("drops an aborted request immediately and ignores a stale answer", async () => {
    const { ask } = mount();
    const controller = new AbortController();
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = ask(question, controller.signal);
    });
    const old = screen.getByRole("alertdialog");
    act(() => {
      controller.abort();
      second = ask({ ...question, cancelLabel: "Keep playing" });
    });
    await expect(first).resolves.toBe(false);
    expect(screen.getByRole("alertdialog")).not.toBe(old);
    fireEvent.click(within(old).getByText(question.confirmLabel));
    const cancel = screen.getByRole("button", { name: "Keep playing" });
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    await expect(second).resolves.toBe(false);
    await expect(ask(question, controller.signal)).resolves.toBe(false);
  });

  it("gives the next question its own double-tap guard and safe focus", async () => {
    const { ask } = mount();
    const complete = vi.fn();
    async function run() {
      if (await ask(question)) complete(await ask({ ...question, title: "Continue?" }));
    }
    act(() => {
      void run();
    });
    const first = screen.getByRole("alertdialog");
    await act(async () => {
      fireEvent.click(within(first).getByText(question.confirmLabel));
    });
    const next = screen.getByRole("alertdialog", { name: "Continue?" });
    expect(next).not.toBe(first);
    expect(within(next).getByText("Cancel")).toHaveFocus();
    const replace = within(next).getByText(question.confirmLabel);
    fireEvent.click(replace, { detail: 1 });
    expect(next).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(replace, { detail: 0 });
    });
    expect(complete.mock.calls).toEqual([[true]]);
  });
});
