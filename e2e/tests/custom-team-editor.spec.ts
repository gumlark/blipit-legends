/**
 * The team editor: a guide in three steps makes a team, one page changes it, and every player
 * has a screen of their own.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  editTeam,
  goAhead,
  openNewTeam,
  openPlayer,
  openRoster,
  openWholeNewTeam,
  resetAppState,
  saveTeam,
} from "../utils/helpers";
import { formTest as it } from "../utils/helpers.pages";

const FIELD_POSITIONS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];

const expectNoSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

/** The first tap on WebKit can land while the editor is still moving, and only focuses the button. */
const backToTeamList = async (page: Page): Promise<void> => {
  const back = page.getByTestId("manage-teams-editor-back-button");
  const list = page.getByTestId("manage-teams-screen");
  await expect(back).toBeVisible();
  await expect(async () => {
    if (!(await list.isVisible())) await back.click();
    await expect(list).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
};

test.beforeEach(async ({ page }) => {
  await resetAppState(page);
});

test.describe("The guide for a new team", () => {
  test("goes from the name to the look to the players and saves", async ({ page }) => {
    await openNewTeam(page);
    await page.getByTestId("custom-team-name-input").fill("Otters");
    await expect(page.getByTestId("custom-team-abbreviation-input")).toHaveValue(/^[A-Z]{2,3}$/);
    // Nothing to save yet, so the guide only leads on.
    await expect(page.getByTestId("custom-team-save-button")).toBeHidden();

    await page.getByTestId("custom-team-next-step").click();
    // The first 3D picture can hold the page up for seconds where there is no graphics card.
    await expect(page.getByTestId("team-step-look")).toHaveAttribute("aria-current", "step", {
      timeout: 15_000,
    });
    await expect(page.getByTestId("team-editor-title")).toBeFocused();
    await expect(page.getByTestId("look-tab-colors")).toBeVisible();
    // The browser's Back goes to the step before, and keeps what was typed.
    await page.goBack();
    await expect(page.getByTestId("custom-team-name-input")).toHaveValue("Otters");
    await page.getByTestId("custom-team-next-step").click();
    await expect(page.getByTestId("look-tab-colors")).toBeVisible();
    await page.getByTestId("custom-team-next-step").click();
    await expect(page.getByText("26 spots still open.")).toBeVisible();

    await page.getByTestId("custom-team-fill-roster-button").click();
    // A phone shows one list at a time. The three switches still say how many are on each.
    const switches = page.getByTestId(/^roster-switch-/);
    const shown = page.getByTestId("custom-team-open-player");
    await expect
      .poll(
        async () => {
          if (await switches.first().isVisible()) {
            const labels = await switches.allTextContents();
            return labels.reduce(
              (sum, label) => sum + Number(label.match(/(\d+)\s*$/)?.[1] ?? 0),
              0,
            );
          }
          return shown.count();
        },
        { timeout: 15_000 },
      )
      .toBe(26);
    await saveTeam(page);
    await expect(page.getByTestId("team-saved-message")).toContainText("Otters");
    await expect(page.getByTestId("custom-team-list")).toContainText("Otters");
  });

  it("says what is missing, and takes a player made by hand with rolled ratings", async ({
    page,
  }) => {
    await openNewTeam(page);
    await page.getByTestId("custom-team-name-input").fill("Incomplete Team");
    const short = page.getByTestId("custom-team-abbreviation-input");
    await short.fill("");
    await openRoster(page);
    await page.getByTestId("custom-team-save-button").click();
    const problems = page.getByTestId("custom-team-editor-error-summary");
    await expect(problems).toBeFocused();
    await expect(problems).toContainText("The lineup is empty");
    await problems.getByRole("button", { name: /short name/i }).click();
    await expect(short).toBeFocused({ timeout: 15_000 });

    // A player added by hand gets the first open position and a screen.
    await openRoster(page);
    await page.getByTestId("custom-team-add-lineup-player-button").click();
    const name = page.getByTestId("custom-team-player-name-input");
    await expect(name).toBeEditable({ timeout: 15_000 });
    await name.fill("Sam Reyes");
    await expect(page.getByTestId("custom-team-player-position-select")).toHaveValue("C");

    // The ratings can be rolled, within the points, and taken back.
    const roll = page.getByTestId("roll-ratings-button");
    await expect(roll).toBeHidden();
    await page.getByTestId("player-tab-ratings").click();
    const player = page.getByTestId("custom-team-player-screen");
    const ratings = () =>
      player
        .getByRole("slider")
        .evaluateAll((all) => all.map((one) => Number((one as HTMLInputElement).value)));
    const before = await ratings();
    await roll.click();
    await expect.poll(ratings).not.toEqual(before);
    await expect(page.getByTestId("picture-message")).toHaveText("180 of 180 points");
    await expect(page.getByTestId("team-editor-said")).toContainText(/contact \d+, power \d+/);
    await expect(roll).toBeFocused();
    const undo = page.getByTestId("team-editor-undo");
    await expect(undo).toHaveAccessibleName(/ratings$/);
    await undo.click();
    expect(await ratings()).toEqual(before);

    await page.getByTestId("custom-team-player-done").click();
    const row = page.getByTestId("custom-team-open-player");
    await expect(row).toContainText("Sam Reyes");
    await expect(row).toBeFocused();
  });
});

test.describe("Work that isn't saved", () => {
  it("is still there after the app was closed, until it is thrown away", async ({
    page,
    context,
  }) => {
    await openWholeNewTeam(page, "Closed App");
    await openPlayer(page);
    await page.getByTestId("player-tab-ratings").click();
    await page.getByRole("slider", { name: "Power" }).fill("12");
    // What a slider does is written a moment later.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("teamDraft:new") ?? ""))
      .toContain('"power":12');
    await page.close();

    const again = await context.newPage();
    await again.goto("/");
    const teams = again.getByTestId("home-manage-teams-button");
    await expect(teams).toContainText("A new team isn’t saved yet");
    await teams.click();
    const goOn = again.getByRole("button", { name: "Continue your new team" });
    await expect(goOn).toBeVisible();
    // It is no team yet.
    await expect(again.getByTestId("custom-team-list-item")).toHaveCount(0);
    await goOn.click();
    await expect(again.getByTestId("custom-team-kept-draft")).toBeVisible();
    await expect(again.getByTestId("custom-team-open-player").first()).toBeVisible();
    await openPlayer(again);
    await again.getByTestId("player-tab-ratings").click();
    await expect(again.getByRole("slider", { name: "Power" })).toHaveValue("12");
    await again.getByTestId("custom-team-player-done").click();

    // A second tab starts its own team, and doesn't touch this one.
    const second = await context.newPage();
    await second.goto("/teams/new");
    await expect(second.getByTestId("custom-team-open-elsewhere")).toBeVisible();
    await expect(second.getByTestId("custom-team-name-input")).toHaveValue("");
    await second.getByTestId("custom-team-name-input").fill("Second");
    await second.close();

    await again.reload();
    await again.getByTestId("custom-team-start-over-button").click();
    await again.getByTestId("team-step-name").click();
    await expect(again.getByTestId("custom-team-name-input")).toHaveValue("");
    await expect.poll(() => again.evaluate(() => localStorage.getItem("teamDraft:new"))).toBeNull();
  });
});

test.describe("A saved team", () => {
  it("keeps everything that was chosen, locks the ratings and asks before changes go", async ({
    page,
  }) => {
    await openNewTeam(page);
    const whole = page.getByTestId("custom-team-regenerate-defaults-button");
    await expect(whole).toContainText("Make the whole team for me");
    await whole.click();
    const teamName = page.getByTestId("custom-team-name-input");
    await expect(teamName).not.toHaveValue("");
    await teamName.fill("Page Team");
    const shortName = page.getByTestId("custom-team-abbreviation-input");
    await expect(shortName).toHaveValue(/^.{2,3}$/);
    const short = await shortName.inputValue();

    const player = await openPlayer(page);
    const position = await player.getByTestId("custom-team-player-position-select").inputValue();
    const hand = await player.getByTestId("custom-team-player-handedness-select").inputValue();
    expect(FIELD_POSITIONS).toContain(position);
    const playerName = await player.getByTestId("custom-team-player-name-input").inputValue();

    await page.getByTestId("player-tab-face").click();
    const faces = player.getByTestId("face-grid");
    const originalFace = await faces.locator("input:checked").getAttribute("data-testid");
    // The locator is live, so read the id before checking or it points at a different face.
    const chosenFace = await faces
      .locator("input:not(:checked)")
      .first()
      .getAttribute("data-testid");
    expect(chosenFace).toBeTruthy();
    expect(chosenFace).not.toBe(originalFace);
    await faces.getByTestId(chosenFace!).check();
    await expect(faces.locator("input:checked")).toHaveAttribute("data-testid", chosenFace!);

    await page.getByTestId("player-tab-body").click();
    const build = player.getByLabel("Build");
    const originalBuild = await build.inputValue();
    const chosenBuild = Number(originalBuild) < 0 ? "1" : "-1";
    await build.fill(chosenBuild);
    await expect(build).toHaveValue(chosenBuild);

    const height = player.getByTestId("player-height");
    const originalHeight = await height.innerText();
    const taller = player.getByRole("button", { name: "Taller" });
    await (
      (await taller.isEnabled()) ? taller : player.getByRole("button", { name: "Shorter" })
    ).click();
    await expect(height).not.toHaveText(originalHeight);
    const chosenHeight = await height.innerText();

    const beards = player.getByRole("radiogroup", { name: "Beard", exact: true });
    const styles = player.getByRole("radiogroup", { name: "Hair", exact: true });

    await page.getByTestId("player-tab-hair").click();
    // Players who are made up have a cut and a beard, or a shave, of their own.
    for (const choices of [styles, beards]) {
      await expect(choices.locator("input:checked")).toHaveCount(1);
      await expect(choices.getByLabel("Own")).not.toBeChecked();
    }
    await styles.getByLabel("Own").check();
    await expect(player.getByLabel("Length")).toHaveCount(0);
    await styles.getByLabel("Dreadlocks").check();
    await player.getByLabel("Length").fill("0.8");
    // The arrow keys go from one choice to the next, as in every list of radio buttons.
    // Checking doesn't move the focus to a beard that they had already, but pressing a key does.
    await beards.getByLabel("Full").check();
    await beards.getByLabel("Full").press("ArrowRight");
    await expect(beards.getByLabel("Long")).toBeChecked();
    await player.getByRole("group", { name: "Beard color" }).getByLabel("Red").check();

    await page.getByTestId("player-tab-face").click();
    await player.getByRole("group", { name: "Eye color" }).getByLabel("Green").check();
    await player.getByLabel("Nose width").fill("0.5");
    await saveTeam(page);

    await page.reload();
    await expect(page.getByTestId("custom-team-list")).toContainText("Page Team");
    await editTeam(page, "Page Team");
    await page.getByTestId("team-step-name").click();
    await expect(shortName).toHaveValue(short);
    // A saved roster is never replaced by a random one.
    await expect(whole).toBeHidden();
    await page.getByTestId("team-step-look").click();
    await expect(page.getByTestId("look-tab-colors")).toBeVisible();

    const savedPlayer = await openPlayer(page);
    await expect(savedPlayer.getByTestId("custom-team-player-position-select")).toHaveValue(
      position,
    );
    await expect(savedPlayer.getByTestId("custom-team-player-handedness-select")).toHaveValue(hand);
    await expect(savedPlayer.getByTestId("custom-team-player-name-input")).toHaveValue(playerName);
    await page.getByTestId("player-tab-face").click();
    await expect(savedPlayer.getByTestId("face-grid").locator("input:checked")).toHaveAttribute(
      "data-testid",
      chosenFace ?? "",
    );
    await page.getByTestId("player-tab-body").click();
    await expect(savedPlayer.getByLabel("Build")).toHaveValue(chosenBuild);
    await expect(savedPlayer.getByTestId("player-height")).toHaveText(chosenHeight);
    await page.getByTestId("player-tab-hair").click();
    await expect(styles.getByLabel("Dreadlocks")).toBeChecked();
    await expect(player.getByLabel("Length")).toHaveValue("0.8");
    await expect(beards.getByLabel("Long")).toBeChecked();
    await expect(
      player.getByRole("group", { name: "Beard color" }).getByLabel("Red"),
    ).toBeChecked();
    await page.getByTestId("player-tab-face").click();
    await expect(
      player.getByRole("group", { name: "Eye color" }).getByLabel("Green"),
    ).toBeChecked();
    await expect(player.getByLabel("Nose width")).toHaveValue("0.5");
    await page.getByTestId("player-tab-ratings").click();
    await expect(savedPlayer.getByTestId("locked-contact")).toBeVisible();
    // Nothing to roll once the ratings are locked.
    await expect(page.getByTestId("roll-ratings-button")).toBeHidden();
    await page.getByTestId("custom-team-player-done").click();

    await page.getByTestId("team-step-name").click();
    await teamName.fill("Other Name");
    await page.getByTestId("custom-team-cancel-button").click();
    const question = page.getByRole("alertdialog", { name: "Discard your changes?" });
    await question.getByRole("button", { name: "Keep editing" }).click();
    await expect(teamName).toHaveValue("Other Name");
    await page.getByTestId("custom-team-cancel-button").click();
    await goAhead(page);
    await expect(page.getByTestId("custom-team-list")).toContainText("Page Team");
    await editTeam(page, "Page Team");
    await backToTeamList(page);
  });
});

test.describe("A player's screen", () => {
  it("the help on ratings opens on top, and going back closes only that", async ({ page }) => {
    await openWholeNewTeam(page, "Still Here");
    await openPlayer(page);
    await page.getByTestId("player-tab-ratings").click();
    const power = page.getByRole("slider", { name: "Power" });
    await power.fill("12");
    const link = page.getByRole("link", { name: "What each stat does" });
    const help = page.getByRole("dialog", { name: "How to Play" });
    const pages = page.context().pages().length;

    await link.click();
    const frame = page.frameLocator('[data-testid="instructions-frame"]');
    await expect(frame.getByRole("heading", { name: "What each stat does" })).toBeInViewport();
    await page.goBack();
    await expect(help).toBeHidden();
    await expect(power).toHaveValue("12");
    await expect(link).toBeFocused();

    // Pages read in the window don't have to be gone through again after it is closed.
    await link.click();
    const heading = frame.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText(/team/i);
    // Links into the app would open a tab, which is how the team got lost.
    await expect(frame.getByText("Manage Teams").first()).toBeAttached();
    await expect(frame.locator('main a[href^="/"]:not([href^="/help/"])')).toHaveCount(0);
    const before = await heading.textContent();
    await frame.locator('main p a[href^="/help/"]').first().click();
    await expect(heading).not.toHaveText(before!);
    await help.getByTestId("instructions-close-button").click();
    await expect(help).toBeHidden();
    await expect(power).toHaveValue("12");
    await link.click();
    const onStats = frame.getByRole("heading", { name: "What each stat does" });
    await expect(onStats).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();
    await expect(power).toHaveValue("12");
    expect(page.context().pages()).toHaveLength(pages);

    // A reload with the window open brings the page back without it.
    // Leaving while the help still loads can crash the test version of Safari, and its storage with it.
    await link.click();
    await expect(onStats).toBeInViewport();
    await page.reload();
    await page.getByTestId("player-tab-ratings").click();
    await expect(power).toHaveValue("12");
    await expect(page).not.toHaveURL(/help=open/);
    await expect(help).toBeHidden();
  });

  it("offers every position, swaps a taken one, and leads on to the next player", async ({
    page,
  }) => {
    await openWholeNewTeam(page);
    const hitter = await openPlayer(page);
    const position = hitter.getByTestId("custom-team-player-position-select");
    const values = await position
      .locator("option")
      .evaluateAll((all) => all.map((one) => (one as HTMLOptionElement).value));
    expect(values).toEqual(expect.arrayContaining(FIELD_POSITIONS));
    await expect(hitter.getByLabel("Bats").locator("option")).toHaveText([
      /Right/,
      /Left/,
      /Switch/,
    ]);

    const mine = await position.inputValue();
    await position.selectOption(mine === "SS" ? "CF" : "SS");
    await expect(hitter.getByTestId("custom-team-position-taken")).toBeVisible();
    await hitter.getByTestId("custom-team-swap-positions").click();
    await expect(hitter.getByTestId("custom-team-position-taken")).toBeHidden();

    const name = page.getByTestId("custom-team-player-name-input");
    const first = await name.inputValue();
    await expect(page.getByTestId("previous-player")).toBeDisabled();
    await page.getByTestId("next-player").click();
    await expect(name).not.toHaveValue(first);
    await page.getByTestId("previous-player").click();
    await expect(name).toHaveValue(first);

    await page.getByTestId("team-editor-back").click();
    const pitcher = await openPlayer(page, { section: "pitchers" });
    await expect(pitcher.getByLabel("Throws")).toBeVisible();
    await expect(pitcher.getByLabel("Bats")).toHaveCount(0);
    await saveTeam(page);
  });
});

it(
  "a player's own color, any color and the listed ones are all in words or in one line on phones",
  { tag: "@once-per-engine" },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await openWholeNewTeam(page);
    const player = await openPlayer(page);
    const strip = (name: string) => player.getByRole("group", { name });
    const expectTidy = async (name: string, natural: string) => {
      const words = strip(name).locator("label", { hasText: /color|hair/ });
      await expect(words).toHaveText([natural, "Any color"]);
      const boxes = await strip(name)
        .locator("label")
        .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
      expect(boxes.length).toBeGreaterThan(6);
      // The two in words side by side, and the circles on one line below them.
      expect(new Set(boxes.map(({ top }) => Math.round(top))).size).toBe(2);
      for (const { width, height } of boxes) expect(Math.min(width, height)).toBeGreaterThan(43.9);
    };

    await page.getByTestId("player-tab-hair").click();
    await player.getByRole("radiogroup", { name: "Beard" }).getByLabel("Full").check();
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 780 });
      await expectTidy("Hair color", "Own color");
      await expectTidy("Beard color", "Same as hair");
      await page.getByTestId("player-tab-face").click();
      await expectTidy("Eye color", "Own color");
      await expectTidy("Brow color", "Same as hair");
      const [faces, eyes] = await Promise.all([
        page.getByTestId("face-grid").boundingBox(),
        strip("Eye color").boundingBox(),
      ]);
      expect(eyes!.y - faces!.y - faces!.height, "space below the faces").toBeGreaterThan(11);
      await page.getByTestId("player-tab-hair").click();
    }

    // Any color can be picked, and the way back is there.
    await strip("Beard color").getByLabel("any color").fill("#ff0000");
    await expect(strip("Beard color").getByLabel("any color, chosen")).toHaveValue("#ff0000");
    await expect(strip("Beard color").locator("svg:visible")).toHaveCount(1);
    await strip("Beard color").getByLabel("Same as hair").check();
    await expect(strip("Beard color").getByLabel("any color, chosen")).toHaveCount(0);
  },
);

test("the notice of a new version doesn't cover Save on a phone or a desktop", async ({ page }) => {
  await page.goto("/teams/new?_sw_update=1");
  const notice = page.getByTestId("update-banner");
  for (const viewport of [
    { width: 393, height: 780 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(notice).toBeVisible();
    const bar = page.getByTestId("custom-team-cancel-button");
    await expect(bar).toBeInViewport({ ratio: 1 });
    // boundingBox waits until the bar stops moving. The 3D picture and the notice
    // keep shifting it, so the wait never ends even when the notice is already clear.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const button = document.querySelector("[data-testid='custom-team-cancel-button']");
            const below = document.querySelector("[data-testid='update-banner']");
            if (!(button instanceof HTMLElement) || !(below instanceof HTMLElement)) return -1;
            const bar = button.getBoundingClientRect();
            const notice = below.getBoundingClientRect();
            return notice.top - (bar.top + bar.height);
          }),
        { timeout: 15_000 },
      )
      .toBeGreaterThanOrEqual(0);
  }
});

test.describe("The team editor on a phone", { tag: "@once-per-engine" }, () => {
  test.use({ viewport: { width: 393, height: 659 } });

  /** Goes through the fields with Tab and back, and looks whether a bar covers the one in use. */
  const expectFocusInSight = async (page: Page) => {
    const under = () =>
      page.evaluate(() => {
        const element = document.activeElement!;
        if (element === document.body) return "";
        const { left, top, width, height } = element.getBoundingClientRect();
        // The top and the bottom edge, just inside: whatever is drawn there has to be the field.
        const covered = [top + 3, top + height - 3].some((y) => {
          const front = document.elementFromPoint(left + width / 2, y);
          return !front || !(element.contains(front) || front.contains(element));
        });
        return covered
          ? element.id || element.getAttribute("data-testid") || element.textContent
          : "";
      });
    const buttonsShow = () =>
      expect(page.getByTestId("custom-team-save-button")).toBeInViewport({ ratio: 1 });
    const walk = async (steps: number) => {
      for (const key of ["Tab", "Shift+Tab"])
        for (let i = 0; i < steps; i++) {
          await page.keyboard.press(key);
          // The first 3D picture can stop the page for seconds without a graphics card.
          await expect.poll(under, { timeout: 15_000 }).toBe("");
        }
    };
    await page.getByTestId("team-step-look").click();
    await buttonsShow();
    await page.getByTestId("team-step-players").click();
    await buttonsShow();
    await walk(40);
    await openPlayer(page);
    for (const tab of ["info", "ratings"]) {
      await page.getByTestId(`player-tab-${tab}`).click();
      await walk(10);
    }
    await page.getByTestId("custom-team-player-done").click();
  };

  // With the 3D picture once, and with its drawing at the other sizes.
  test("what has focus is never under the bars on a phone", async ({ page }) => {
    await openWholeNewTeam(page);
    await expectFocusInSight(page);
  });

  for (const [name, sizes] of [
    [
      "on phones held sideways",
      [
        [667, 375],
        [640, 360],
      ],
    ],
    [
      "in low windows",
      [
        [1024, 600],
        [1280, 680],
      ],
    ],
  ] as const)
    it(`what has focus is never under the bars ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
      await openWholeNewTeam(page);
      for (const [width, height] of sizes)
        await it.step(`${width}x${height}`, async () => {
          await page.setViewportSize({ width, height });
          await expectFocusInSight(page);
        });
    });

  test(
    "the list shows players as they look, and the picture's buttons keep clear of the player",
    { tag: "@desktop-only" },
    async ({ page }) => {
      test.setTimeout(150_000);
      await openWholeNewTeam(page);
      await page.getByTestId("team-step-players").click();
      const pictures = page.locator("[data-photo]");
      await expect(pictures.first()).toBeVisible();
      await expect(page.locator('[data-photo="own"]')).toHaveCount(await pictures.count(), {
        timeout: 90_000,
      });

      // The buttons stand down the sides of the picture, clear of the face and of each other.
      const player = await openPlayer(page);
      const model = page.getByTestId("uniform-model");
      if (!(await model.isVisible())) test.skip(true, "This browser has no 3D preview.");
      await expect(model).toHaveAttribute("data-ready", "true", { timeout: 60_000 });

      const picture = model.getByRole("img");
      const pictureBox = await picture.boundingBox();
      expect(pictureBox).not.toBeNull();
      expect(pictureBox!.height).toBeGreaterThan(50);
      const viewport = page.viewportSize()!;

      const toolbar = model.getByTestId("look-controls");
      const turnLeft = toolbar.getByRole("button", { name: "Turn left" });
      const turnRight = toolbar.getByRole("button", { name: "Turn right" });
      await expect(turnLeft).toBeVisible();
      await expect(turnRight).toBeVisible();
      const uniforms = page.getByRole("group", { name: "Uniform", exact: true });
      const buttons = [
        ...(await toolbar.getByRole("button").all()),
        ...(await uniforms.getByRole("button").all()),
      ];
      expect(buttons).toHaveLength(8);
      const boxes = [];
      for (const button of buttons) {
        await expect(button).toHaveAccessibleName(/\S/);
        const box = (await button.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        // The middle two thirds are for the player.
        const left = box.x - pictureBox!.x;
        expect(left + box.width <= pictureBox!.width / 5 || left >= pictureBox!.width * 0.8).toBe(
          true,
        );
        expect(box.y).toBeGreaterThanOrEqual(pictureBox!.y);
        expect(box.y + box.height).toBeLessThanOrEqual(pictureBox!.y + pictureBox!.height);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        for (const other of boxes) {
          const across = Math.max(box.x - other.x - other.width, other.x - box.x - box.width);
          const down = Math.max(box.y - other.y - other.height, other.y - box.y - box.height);
          expect(Math.max(across, down)).toBeGreaterThanOrEqual(7.5);
        }
        boxes.push(box);
      }
      await turnLeft.click();
      await expect(turnLeft).toBeVisible();
      await expect(turnRight).toBeVisible();

      await page.getByTestId("player-tab-gear").click();
      const highSocks = player.getByLabel("High socks");
      const longSleeves = player.getByLabel("Long sleeves");
      await expect(highSocks).toBeVisible();
      await expect(longSleeves).toBeVisible();
      await expect(player.getByRole("radiogroup", { name: "Batting gloves" })).toBeVisible();
      const highSocksBox = await highSocks.boundingBox();
      const longSleevesBox = await longSleeves.boundingBox();
      expect(highSocksBox).not.toBeNull();
      expect(longSleevesBox).not.toBeNull();
      expect(Math.abs(highSocksBox!.y - longSleevesBox!.y)).toBeLessThan(2);
      expect(longSleevesBox!.x).toBeGreaterThan(highSocksBox!.x);
      await expectNoSidewaysScroll(page);
    },
  );

  test("fits the width on every step, and the ways on, out and to saving always show", async ({
    page,
  }) => {
    const teams = page.getByTestId("home-manage-teams-button");
    await expect(teams).toHaveCSS("cursor", "pointer");
    await teams.click();
    await page.getByTestId("manage-teams-create-button").click();
    await backToTeamList(page);
    await page.getByTestId("header-home").click();

    await openWholeNewTeam(page);
    await expect(page.getByTestId("custom-team-cancel-button")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("custom-team-next-step")).toBeInViewport({ ratio: 1 });
    await expectNoSidewaysScroll(page);
    await page.getByTestId("custom-team-next-step").click();
    for (const tab of ["colors", "jersey", "mascot"]) {
      await page.getByTestId(`look-tab-${tab}`).click();
      await expectNoSidewaysScroll(page);
    }
    await openRoster(page);
    await expect(page.getByTestId("custom-team-save-button")).toBeInViewport({ ratio: 1 });
    await expectNoSidewaysScroll(page);
    const player = await openPlayer(page);
    await expect(page.getByTestId("custom-team-player-handedness-select")).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByTestId("player-tab-ratings").click();
    const contact = page.getByRole("slider", { name: "Contact" });
    await contact.scrollIntoViewIfNeeded();
    await expect(contact).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.getByTestId("player-tab-face").click();
    const faces = player.getByTestId("face-grid");
    const chosen = faces.getByRole("radio").nth(2);
    await chosen.check();
    await expect(chosen).toBeChecked();
    await expect(player.getByRole("slider", { name: "Jaw" })).toBeAttached();
    await expectNoSidewaysScroll(page);

    await page.getByTestId("player-tab-hair").click();
    for (const name of ["Hair", "Beard"])
      await expect(player.getByRole("radiogroup", { name, exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.getByTestId("player-tab-body").click();
    await expect(player.getByTestId("player-height")).toBeVisible();
    await expect(player.getByLabel("Build")).toBeVisible();
    await expect(player.getByRole("button", { name: "Taller" })).toBeEnabled();

    await page.getByTestId("player-tab-gear").click();
    for (const name of ["High socks", "Long sleeves"]) {
      await expect(player.getByLabel(name, { exact: true })).toBeVisible();
    }
    await expect(player.getByRole("radiogroup", { name: "Batting gloves" })).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await expectNoSidewaysScroll(page);
  });
});

test.describe("Moving players by hand", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  it("the keyboard, a drag to the bench and a quick drag on a slow device move players", async ({
    page,
    browserName,
  }) => {
    await openWholeNewTeam(page);
    const lineup = await openRoster(page);
    const names = lineup.getByTestId("custom-team-open-player");
    const [first, second] = await names.allTextContents();
    const handle = lineup.getByRole("button", { name: /^Move / }).first();
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(handle).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByText(/ is over /)).toBeAttached();
    await page.keyboard.press("Space");
    await expect
      .poll(async () => (await names.allTextContents()).slice(0, 2))
      .toEqual([second, first]);

    // A starter dragged onto the bench trades places with whoever is there.
    const bench = page.getByTestId("custom-team-bench-section");
    const row = "custom-team-open-player";
    const starter = await lineup.getByTestId(row).nth(1).getAttribute("id");
    const from = await lineup
      .getByRole("button", { name: /^Move / })
      .nth(1)
      .boundingBox();
    const to = await bench
      .getByRole("button", { name: /^Move / })
      .nth(2)
      .boundingBox();
    await page.mouse.move(from!.x + 10, from!.y + 10);
    await page.mouse.down();
    await page.mouse.move(to!.x, to!.y, { steps: 8 });
    await page.mouse.move(to!.x + 10, to!.y + 10, { steps: 4 });
    await page.mouse.up();
    await expect(bench.getByTestId(row).nth(2)).toHaveAttribute("id", starter!);
    await expect(lineup.getByTestId(row)).toHaveCount(9);
    await expect(bench.getByTestId(row)).toHaveCount(4);

    // Only Chrome's engine can be slowed down.
    if (browserName !== "chromium") return;
    const handles = lineup.getByRole("button", { name: /^Move / });
    const moved = (await names.nth(1).getAttribute("id"))!;
    const [start, end] = [await handles.nth(1).boundingBox(), await handles.nth(2).boundingBox()];
    const slow = await page.context().newCDPSession(page);
    await slow.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    await page.mouse.move(start!.x + 10, start!.y + 10);
    await page.mouse.down();
    await page.mouse.move(end!.x + 10, end!.y + 10);
    await page.mouse.up();
    await expect(names.nth(2)).toHaveAttribute("id", moved);
  });
});
