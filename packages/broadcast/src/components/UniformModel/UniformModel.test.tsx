import { UniformScene } from "@blipit/scene3d/renderer/UniformScene";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import UniformModel from ".";

vi.mock("@blipit/scene3d/renderer/UniformScene", () => ({ UniformScene: { create: vi.fn() } }));
const create = vi.mocked(UniformScene.create);
const scene = {
  dress: vi.fn(),
  clear: vi.fn(),
  photograph: vi.fn(),
  turn: vi.fn(),
  zoom: vi.fn(),
  frameOn: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
};
const team = {
  colors: { primary: "#4b2a7b", secondary: "#ffd700" },
  abbreviation: "EAG",
  logo: { id: "ct_a", name: "Eagles", city: "Pomona", logo: { mascot: "eagle" } },
};

const label = "Two players";
const smith = { id: "a", lastName: "Smith", number: "7", holds: "glove", side: "R" } as const;

beforeEach(() => {
  vi.clearAllMocks();
  create.mockResolvedValue(scene as unknown as UniformScene);
});

describe("UniformModel", () => {
  it("dresses the players again when a color changes", async () => {
    const { rerender } = render(<UniformModel label={label} {...team} />);
    expect(screen.getByText("Loading 3D…")).toBeInTheDocument();
    await waitFor(() => expect(scene.dress).toHaveBeenCalledWith(team, undefined));
    const colors = { ...team.colors, primary: "#c8102e" };
    rerender(<UniformModel label={label} {...team} colors={colors} />);
    await waitFor(() =>
      expect(scene.dress).toHaveBeenLastCalledWith({ ...team, colors }, undefined),
    );
    expect(scene.dress).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("dresses the players again when a mascot is picked, and when it is taken back", async () => {
    const { rerender } = render(<UniformModel label={label} {...team} />);
    await waitFor(() => expect(scene.dress).toHaveBeenCalledWith(team, undefined));
    for (const mascot of ["fox", undefined]) {
      const logo = { ...team.logo, logo: mascot ? { mascot } : undefined };
      rerender(<UniformModel label={label} {...team} logo={logo} />);
      await waitFor(() =>
        expect(scene.dress).toHaveBeenLastCalledWith({ ...team, logo }, undefined),
      );
    }
    // The same logo in a new object is nothing new.
    rerender(<UniformModel label={label} {...team} logo={{ ...team.logo, logo: undefined }} />);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(scene.dress).toHaveBeenCalledTimes(3);
  });

  it("frames a new body part without redressing or rebuilding the player", async () => {
    const { rerender } = render(
      <UniformModel label={label} {...team} site="home" shot="whole" viewKey="body" />,
    );
    const surface = await screen.findByRole("img", { name: label });
    surface.focus();
    fireEvent.keyDown(surface, { key: "+" });
    expect(scene.zoom).toHaveBeenLastCalledWith(1.25);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in on face" }));
    expect(scene.frameOn).toHaveBeenLastCalledWith("face");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(scene.zoom).toHaveBeenLastCalledWith(0.8);
    rerender(<UniformModel label={label} {...team} site="home" shot="whole" viewKey="gear" />);
    expect(scene.frameOn).toHaveBeenLastCalledWith("whole");
    expect(scene.zoom).toHaveBeenLastCalledWith(1);
    expect(scene.dress).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("inspects the home face from a pair, then restores the pair when requested", async () => {
    const inspect = vi.fn();
    const { rerender } = render(
      <UniformModel label={label} {...team} site="both" onInspectHome={inspect} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Zoom in on face" }));
    expect(inspect).toHaveBeenCalledOnce();
    rerender(<UniformModel label={label} {...team} site="home" />);
    expect(scene.frameOn).toHaveBeenLastCalledWith("face");
    rerender(<UniformModel label={label} {...team} site="road" />);
    await waitFor(() =>
      expect(scene.dress).toHaveBeenLastCalledWith({ ...team, site: "road" }, undefined),
    );
    expect(scene.frameOn).toHaveBeenLastCalledWith("face");
    rerender(<UniformModel label={label} {...team} site="both" />);
    expect(scene.frameOn).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByRole("button", { name: "Zoom in on face" })).toBeVisible();
    expect(create).toHaveBeenCalledOnce();
  });

  it("frames the part of a player that is being changed", async () => {
    const { rerender } = render(
      <UniformModel label="Smith" {...team} players={[smith]} shot="face" />,
    );
    await waitFor(() => expect(scene.frameOn).toHaveBeenLastCalledWith("face"));
    fireEvent.click(await screen.findByRole("button", { name: "Turn right" }));
    rerender(<UniformModel label="Smith" {...team} players={[smith]} shot="legs" />);
    expect(scene.frameOn).toHaveBeenLastCalledWith("legs");
    // Another part of the same player needs no new clothes, and they stay turned.
    expect(scene.dress).toHaveBeenCalledTimes(1);
    expect(scene.turn).toHaveBeenLastCalledWith(Math.PI / 4);
    rerender(<UniformModel label={label} {...team} />);
    expect(scene.frameOn).toHaveBeenLastCalledWith(undefined);
  });

  it("shows the given player and says who it is, with a drawing until then", async () => {
    const { rerender } = render(
      <UniformModel label="Smith, Shortstop" {...team} players={[smith]}>
        <i>drawing</i>
      </UniformModel>,
    );
    expect(screen.getByText("drawing")).toBeInTheDocument();
    await waitFor(() => expect(scene.dress).toHaveBeenCalledWith(team, [smith]));
    expect(screen.getByRole("img", { name: "Smith, Shortstop" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("drawing")).not.toBeInTheDocument());
    const bat = { ...smith, holds: "bat" } as const;
    rerender(<UniformModel label={label} {...team} players={[bat]} />);
    await waitFor(() => expect(scene.dress).toHaveBeenLastCalledWith(team, [bat]));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("clears the picture as soon as somebody else is asked for", async () => {
    const { rerender } = render(<UniformModel label={label} {...team} players={[smith]} />);
    const model = screen.getByTestId("uniform-model");
    await waitFor(() => expect(model).toHaveAttribute("data-ready", "true"));
    expect(scene.clear).not.toHaveBeenCalled();
    let arrive = () => {};
    scene.dress.mockReturnValueOnce(new Promise<void>((resolve) => (arrive = resolve)));
    const jones = { ...smith, id: "b", lastName: "Jones" };
    rerender(<UniformModel label={label} {...team} players={[jones]} />);
    expect(scene.clear).toHaveBeenCalledTimes(1);
    expect(model).toHaveAttribute("data-ready", "false");
    // Without the wait that typing gets.
    await waitFor(() => expect(scene.dress).toHaveBeenCalledTimes(2), { timeout: 200 });
    await act(async () => arrive());
    expect(model).toHaveAttribute("data-ready", "true");
    // His own changes leave him there.
    rerender(<UniformModel label={label} {...team} players={[{ ...jones, number: "8" }]} />);
    expect(model).toHaveAttribute("data-ready", "true");
    expect(scene.clear).toHaveBeenCalledTimes(1);
  });

  it("clears it again for each of two players in a row", async () => {
    const { rerender } = render(<UniformModel label={label} {...team} players={[smith]} />);
    const model = screen.getByTestId("uniform-model");
    await waitFor(() => expect(model).toHaveAttribute("data-ready", "true"));
    for (const id of ["b", "c"])
      rerender(<UniformModel label={label} {...team} players={[{ ...smith, id }]} />);
    expect(scene.clear).toHaveBeenCalledTimes(2);
  });

  it("frees the graphics card when it closes", async () => {
    const { unmount } = render(<UniformModel label={label} {...team} />);
    await waitFor(() => expect(scene.dress).toHaveBeenCalled());
    unmount();
    expect(scene.dispose).toHaveBeenCalledTimes(1);
  });

  it("says so when the players can't load", async () => {
    create.mockRejectedValue(new Error("offline"));
    render(
      <UniformModel label={label} {...team} players={[smith]}>
        drawing
      </UniformModel>,
    );
    expect(await screen.findByText(/couldn't load/)).toBeInTheDocument();
    expect(screen.getByText("drawing")).toBeInTheDocument();
    create.mockResolvedValue(scene as unknown as UniformScene);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(scene.dress).toHaveBeenCalledWith(team, [smith]));
    expect(screen.queryByText(/couldn't load/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("img")).toHaveFocus());
  });

  it("says so and can retry when dressing newly opened players fails", async () => {
    scene.dress.mockRejectedValueOnce(new Error("offline"));
    render(<UniformModel label={label} {...team} players={[smith]} />);
    expect(await screen.findByText(/couldn't load/)).toBeInTheDocument();

    scene.dress.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(scene.dress).toHaveBeenLastCalledWith(team, [smith]));
    expect(screen.queryByText(/couldn't load/)).not.toBeInTheDocument();
  });

  it("offers to try again when the graphics card drops the picture", async () => {
    const { container, rerender } = render(<UniformModel label={label} {...team} />);
    await waitFor(() => expect(scene.dress).toHaveBeenCalled());
    (await screen.findByRole("button", { name: "Turn left" })).focus();
    fireEvent(container.querySelector("canvas")!, new Event("webglcontextlost"));
    // Picking another color must not bring back an empty picture.
    rerender(<UniformModel label={label} {...team} abbreviation="NEW" />);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(scene.dress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus();
  });

  it("throws away players that finish loading after it closed", async () => {
    let finish = (_: UniformScene) => {};
    create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { unmount } = render(<UniformModel label={label} {...team} />);
    await waitFor(() => expect(create).toHaveBeenCalled());
    unmount();
    finish(scene as unknown as UniformScene);
    await waitFor(() => expect(scene.dispose).toHaveBeenCalledTimes(1));
    expect(scene.dress).not.toHaveBeenCalled();
  });

  describe("album", () => {
    const jones = { ...smith, id: "b", lastName: "Jones" };
    const photos = new Map<string, string | null>();
    const album = {
      players: [smith, jones],
      has: ({ id }: { id: string }) => photos.has(id),
      keep: vi.fn(({ id }: { id: string }, photo: string | null) => void photos.set(id, photo)),
      fail: vi.fn(),
    };
    beforeEach(() => photos.clear());

    it("takes a photo of everybody who has none, one after another", async () => {
      photos.set("a", "data:old");
      scene.photograph.mockResolvedValue("data:new");
      const { rerender } = render(<UniformModel label={label} {...team} album={album} />);
      await waitFor(() => expect(photos.get("b")).toBe("data:new"), { timeout: 4000 });
      expect(scene.photograph).toHaveBeenCalledTimes(1);
      expect(scene.photograph).toHaveBeenCalledWith(team, jones);

      const brown = { ...smith, id: "c", lastName: "Brown" };
      const more = { ...album, players: [smith, jones, brown] };
      rerender(<UniformModel label={label} {...team} album={more} />);
      await waitFor(() => expect(photos.get("c")).toBe("data:new"), { timeout: 4000 });
      expect(scene.photograph).toHaveBeenCalledTimes(2);
    });

    it("waits while a window asks something", async () => {
      scene.photograph.mockResolvedValue("data:new");
      const question = document.body.appendChild(document.createElement("dialog"));
      question.setAttribute("open", "");
      const looks = vi.spyOn(document, "querySelector");
      render(<UniformModel label={label} {...team} album={album} />);
      await waitFor(() => expect(looks.mock.calls.length).toBeGreaterThan(3), { timeout: 4000 });
      expect(scene.photograph).not.toHaveBeenCalled();
      question.remove();
      await waitFor(() => expect(photos.get("b")).toBe("data:new"), { timeout: 4000 });
      looks.mockRestore();
    });

    it("goes on after one that can't be taken", async () => {
      scene.photograph.mockRejectedValueOnce(new Error("offline")).mockResolvedValue("data:new");
      render(<UniformModel label={label} {...team} album={album} />);
      await waitFor(() => expect(photos.get("b")).toBe("data:new"), { timeout: 4000 });
      expect(photos.get("a")).toBeNull();
    });

    it("says that there won't be any when the players can't load", async () => {
      create.mockRejectedValue(new Error("offline"));
      render(<UniformModel label={label} {...team} album={album} />);
      await waitFor(() => expect(album.fail).toHaveBeenCalled());
      expect(scene.photograph).not.toHaveBeenCalled();
    });
  });
});
