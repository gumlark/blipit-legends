import type { LogoTeam } from "@feat/teamLogos/art/types";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TeamWithRoster } from "@storage/types";
import { clearDrafts } from "@test/clearDrafts";
import { makeTeam } from "@test/helpers/customTeams";
import { click, openLook, openPart, renderEditor, save } from "@test/helpers/teamEditor";

import { generateDefaultCustomTeamDraft } from "../../generation/generateDefaultTeam";
import { editorReducer, editorStateToCreateInput, initEditorState } from "./editorState";

vi.mock("@blipit/broadcast/support", () => ({ canRun3D: vi.fn(() => true) }));
vi.mock("@blipit/broadcast/components/UniformModel", () => ({
  default: ({ children: _, ...props }: { children: React.ReactNode }) => (
    <output data-testid="uniform-model">{JSON.stringify(props)}</output>
  ),
}));
// Three mascots with a plain picture each, in place of a hundred detailed drawings.
vi.mock("@feat/teamLogos/art", () => {
  const MASCOT_OPTIONS = [
    { id: "bear", label: "Bear" },
    { id: "eagle", label: "Eagle" },
    { id: "fox", label: "Fox" },
  ];
  const mascotIdOf = ({ mascot, nickname }: LogoTeam) =>
    mascot ?? MASCOT_OPTIONS.find(({ label }) => nickname.startsWith(label))?.id ?? "bear";
  return {
    MASCOT_OPTIONS,
    mascotIdOf,
    drawMascot: (team) => `<svg>${mascotIdOf(team)}</svg>`,
    drawCapLetter: () => "<svg />",
  } satisfies typeof import("@feat/teamLogos/art");
});
vi.mock("@feat/teamLogos/hooks/useLogoArt", async () => {
  const art = await import("@feat/teamLogos/art");
  return { useLogoArt: () => art };
});
vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));

const createTeam = vi.fn();
const updateTeam = vi.fn();

const roster = editorStateToCreateInput(
  editorReducer(initEditorState(), {
    type: "APPLY_DRAFT",
    draft: generateDefaultCustomTeamDraft(1),
  }),
).roster;
const team = makeTeam({
  id: "ct_a",
  name: "Eagles",
  abbreviation: "EAG",
  roster: { schemaVersion: 1, ...roster } as TeamWithRoster["roster"],
});

const show = (existing?: TeamWithRoster) => {
  renderEditor({ team: existing });
  // A new team is complete once it has players.
  if (!existing) click("custom-team-regenerate-defaults-button");
  openLook("mascot");
};

const openPicker = async () => {
  fireEvent.click(screen.getByTestId("mascot-picker-toggle"));
  return screen.findByRole<HTMLInputElement>("radio", { name: "Fox" });
};
const bigLogo = () =>
  screen.getAllByTestId("team-logo")[0].querySelector("img")?.getAttribute("src");

describe("the logo in the team editor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearDrafts();
    createTeam.mockResolvedValue("ct_new");
    updateTeam.mockResolvedValue(undefined);
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [],
      loading: false,
      failed: false,
      createTeam,
      updateTeam,
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });
  });

  it("draws the mascot from the name until one is picked", async () => {
    show(team);
    const fox = await openPicker();
    expect(fox.checked).toBe(false);
    const fromName = bigLogo();
    expect(fromName).toMatch(/^data:image\/svg/);
    fireEvent.click(fox);
    expect(fox.checked).toBe(true);
    expect(bigLogo()).not.toBe(fromName);
    fireEvent.click(screen.getByTestId("mascot-from-name"));
    expect(fox.checked).toBe(false);
    expect(bigLogo()).toBe(fromName);
  });

  it("keeps a renamed team's mascot, unless the user wants the one from the new name", async () => {
    show(team);
    const mascot = await openPicker();
    expect(mascot.checked).toBe(false);
    openPart("name");
    fireEvent.change(screen.getByTestId("custom-team-name-input"), { target: { value: "Foxes" } });
    await save();
    expect(updateTeam).toHaveBeenLastCalledWith("ct_a", {
      name: "Foxes",
      logo: { mascot: "eagle" },
    });
  });

  it("gives a renamed team the mascot from its new name when asked to", async () => {
    show(team);
    await openPicker();
    openPart("name");
    fireEvent.change(screen.getByTestId("custom-team-name-input"), { target: { value: "Foxes" } });
    openLook("mascot");
    fireEvent.click(screen.getByTestId("mascot-from-name"));
    await save();
    expect(updateTeam).toHaveBeenLastCalledWith("ct_a", { name: "Foxes" });
  });

  it("finds a mascot by its name", async () => {
    show(team);
    await openPicker();
    const search = screen.getByTestId("mascot-search");
    fireEvent.change(search, { target: { value: "fox" } });
    await waitFor(() => expect(screen.queryByRole("radio", { name: "Bear" })).toBeNull());
    expect(screen.getByRole("radio", { name: "Fox" })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "xyzzy" } });
    expect(await screen.findByText("No mascot by that name.")).toBeInTheDocument();
  });

  it("saves only the mascot when only it changed", async () => {
    show(team);
    fireEvent.click(await openPicker());
    await save();
    expect(updateTeam).toHaveBeenCalledWith("ct_a", { logo: { mascot: "fox" } });
  });

  it("saves going back to the mascot from the name", async () => {
    show({ ...team, logo: { mascot: "fox" } });
    fireEvent.click(screen.getByTestId("mascot-from-name"));
    await save();
    expect(updateTeam).toHaveBeenCalledWith("ct_a", { logo: null });
  });

  it("saves taking the logo off the uniforms, and keeps the picked mascot", async () => {
    show({ ...team, logo: { mascot: "fox" } });
    const worn = screen.getByLabelText<HTMLInputElement>(/caps and sleeves in 3D/);
    expect(worn.checked).toBe(true);
    fireEvent.click(worn);
    await save();
    const logo = { mascot: "fox", hiddenOnUniforms: true };
    expect(updateTeam).toHaveBeenCalledWith("ct_a", { logo });
  });

  it("goes back to the mascot from the name without putting it on the uniforms", async () => {
    show({ ...team, logo: { mascot: "fox", hiddenOnUniforms: true } });
    expect(screen.getByTestId<HTMLInputElement>("logo-on-uniforms").checked).toBe(false);
    fireEvent.click(screen.getByTestId("mascot-from-name"));
    await save();
    expect(updateTeam).toHaveBeenCalledWith("ct_a", { logo: { hiddenOnUniforms: true } });
  });

  it("saves putting the logo back on the uniforms", async () => {
    show({ ...team, logo: { hiddenOnUniforms: true } });
    fireEvent.click(screen.getByTestId("logo-on-uniforms"));
    await save();
    expect(updateTeam).toHaveBeenCalledWith("ct_a", { logo: null });
  });

  it("shows plain uniforms on the 3D players while the logo is off", async () => {
    show(team);
    fireEvent.click(screen.getByTestId("logo-on-uniforms"));
    const shown = JSON.parse((await screen.findByTestId("uniform-model")).textContent!);
    expect(shown.logo.logo).toEqual({ hiddenOnUniforms: true });
  });

  it("saves a new team with its mascot", async () => {
    show();
    fireEvent.click(await openPicker());
    await save();
    expect(createTeam.mock.calls[0][0].logo).toEqual({ mascot: "fox" });
  });

  it("keeps a mascot it doesn't know, from a newer version", async () => {
    show({ ...team, logo: { mascot: "narwhal" } });
    expect(await screen.findByText(/newer version/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("mascot-picker-toggle"));
    expect(screen.getByTestId("mascot-picker").textContent).toMatch(/newer version/);
    fireEvent.click(screen.getByTestId("logo-on-uniforms"));
    await save();
    expect(updateTeam).toHaveBeenCalledWith("ct_a", {
      logo: { mascot: "narwhal", hiddenOnUniforms: true },
    });
  });
});
