import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import HelpLink from ".";

const HELP = "/help/teams/#what-each-stat-does";

const draw = (address = "/teams/new?part=players") => {
  const router = createMemoryRouter(
    [{ path: "/teams/new", element: <HelpLink href={HELP}>What each stat does</HelpLink> }],
    { initialEntries: [address] },
  );
  // The memory router has its own history, so the browser's way back is passed on to it.
  vi.spyOn(window.history, "back").mockImplementation(() => void router.navigate(-1));
  render(<RouterProvider router={router} />);
  return router;
};
const pressLink = (init?: MouseEventInit) =>
  fireEvent.click(screen.getByRole("link", { name: "What each stat does" }), init);
const dialog = () => screen.getByTestId<HTMLDialogElement>("instructions-modal");

describe("HelpLink", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    });
  });

  it("shows the page in a window on top, not in another tab", async () => {
    const router = draw();
    expect(screen.queryByTestId("instructions-frame")).not.toBeInTheDocument();
    pressLink();
    expect(await screen.findByTestId("instructions-frame")).toHaveAttribute("src", HELP);
    expect(dialog().open).toBe(true);
    expect(screen.getByText("What each stat does")).not.toHaveAttribute("target");
    expect(router.state.location.search).toBe("?part=players&help=open");
  });

  it("closes only the window when going back", async () => {
    const router = draw();
    pressLink();
    await waitFor(() => expect(dialog().open).toBe(true));
    await router.navigate(-1);
    await waitFor(() => expect(dialog().open).toBe(false));
    expect(router.state.location.search).toBe("?part=players");
    expect(window.history.back).not.toHaveBeenCalled();
  });

  it("leaves nothing in the history when it is closed with its button", async () => {
    const router = draw();
    const { key } = router.state.location;
    pressLink();
    await waitFor(() => expect(dialog().open).toBe(true));
    fireEvent.click(screen.getByTestId("instructions-close-button"));
    await waitFor(() => expect(router.state.location.search).toBe("?part=players"));
    expect(router.state.location.key).toBe(key);
    expect(window.history.back).toHaveBeenCalledTimes(1);
  });

  it("doesn't open by itself after a reload, and still opens when it is pressed", async () => {
    const router = draw("/teams/new?part=players&help=open");
    await waitFor(() => expect(router.state.location.search).toBe("?part=players"));
    expect(HTMLDialogElement.prototype.showModal).not.toHaveBeenCalled();
    pressLink();
    await waitFor(() => expect(dialog().open).toBe(true));
    expect(screen.getByTestId("instructions-frame")).toHaveAttribute("data-over-form", "true");
  });

  it("leaves the browser's own way to open a tab alone", () => {
    const router = draw();
    pressLink({ ctrlKey: true });
    expect(router.state.location.search).toBe("?part=players");
  });
});
