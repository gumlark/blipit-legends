import { expect, type Locator, type Page } from "@playwright/test";

/** Use stage coordinates so keyboard scrolling doesn't look like field movement. */
export const parkGeometry = (field: Locator) =>
  field.evaluate((el) => {
    const stage = el.closest('[data-testid="broadcast-stage"]')!.getBoundingClientRect();
    return [el, ...el.querySelectorAll(':scope > svg, [data-base], [data-detail="home"]')].map(
      (node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x - stage.x, y - stage.y, width, height];
      },
    );
  });

/** Only scroll areas a finger can move, then check the control is on top.
 * In short landscape windows main uses display: contents. */
export const canReach = (control: Locator): Promise<boolean> =>
  control.evaluate((el) => {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (parent === document.scrollingElement) {
        // The root can scroll with overflow: visible. Its bounding rect moves
        // with the document, so use the viewport rather than that rect.
        const rootOverflow = getComputedStyle(parent).overflowY;
        const bodyOverflow = document.body && getComputedStyle(document.body).overflowY;
        if (
          /^(hidden|clip)$/.test(rootOverflow) ||
          (rootOverflow === "visible" && bodyOverflow && /^(hidden|clip)$/.test(bodyOverflow))
        )
          continue;
        if (parent.scrollHeight > parent.clientHeight) {
          const box = el.getBoundingClientRect();
          parent.scrollTop += box.top + box.height / 2 - window.innerHeight / 2;
        }
        continue;
      }
      if (
        !/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY) ||
        parent.scrollHeight <= parent.clientHeight
      )
        continue;
      const box = el.getBoundingClientRect();
      const frame = parent.getBoundingClientRect();
      parent.scrollTop += box.top + box.height / 2 - frame.top - frame.height / 2;
    }
    const { x, y, width, height } = el.getBoundingClientRect();
    const top = document.elementFromPoint(x + width / 2, y + height / 2);
    return el === top || el.contains(top);
  });

/** The compact live score or a legacy recording's own scoreboard, never the folded table. */
export const gameScore = (page: Page): Locator =>
  page
    .getByTestId("broadcast-scorebug")
    .or(page.locator('[data-testid="scoreboard"]:not([data-testid="broadcast-final"] *)'));

/** Keep identifying the same control while its name changes or a help dialog makes it inert. */
export const playbackButton = (page: Page): Locator =>
  page
    .getByTestId("broadcast-transport")
    .locator('button[aria-label="Pause"], button[aria-label="Resume"]')
    .or(page.getByTestId("pause-play-button"));

/** Close the note about a pitch that was saved before the picture showed it.
 * It covers the toolbar until someone chooses to go back to the broadcast. */
export async function dismissUnseenPitch(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: /pitch was saved before the broadcast/i });
  if ((await dialog.count()) === 0) return;
  const action = dialog.getByRole("button", { name: /Back to broadcast|^Dismiss$/ });
  if (!(await action.isVisible())) return;
  await action.click();
  await expect(dialog).toBeHidden();
}

/** Open a live or legacy field panel by its accessible name after a view change or reload. */
export async function openClassicPanel(
  page: Page,
  name: "Manager" | "Simulation" | "Broadcast settings" | "More" = "Manager",
): Promise<void> {
  await dismissUnseenPitch(page);
  // The open sheet covers its own toolbar on phones, including the original opener.
  const button = page.getByRole("button", { name, exact: true, includeHidden: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await page.keyboard.press("Shift");
    await button.click();
  }
  await expect(button).toHaveAttribute("aria-expanded", "true");
}

/** The same settings select controls TV, Radio and the overhead field at every width. */
export async function openBroadcastSpeed(page: Page): Promise<Locator> {
  await openClassicPanel(page, "Broadcast settings");
  return page
    .getByTestId("broadcast-settings")
    .getByRole("combobox", { name: "Speed", exact: true });
}

/** All live displays fold their line score and stats. Old recordings can still show them inline. */
export async function openGameDetails(page: Page): Promise<void> {
  const details = page.getByTestId("game-details");
  if ((await details.count()) === 0 || (await details.getAttribute("open")) !== null) return;
  // The page's own click, as in 3D the picture's controls may be moving over the line.
  await details.locator("> summary").dispatchEvent("click");
  await expect(details).toHaveAttribute("open");
}

/** Fold the table again without scrolling the live picture out of view. */
export async function closeGameDetails(page: Page): Promise<void> {
  const details = page.getByTestId("game-details");
  await expect(details).toHaveAttribute("open");
  await details.locator("> summary").dispatchEvent("click");
  await expect(details).not.toHaveAttribute("open");
}

/** Switches the play-by-play from a line for each play to every pitch. */
export async function showEveryPitch(page: Page): Promise<void> {
  await openGameDetails(page);
  const button = page.getByRole("button", { name: "Show every pitch" });
  if (await button.isVisible()) await button.click();
}

/** Shows every pitch and waits until at least `count` log entries are visible. */
export async function waitForLogLines(page: Page, count: number, timeout = 60_000): Promise<void> {
  await showEveryPitch(page);
  await expect(page.getByTestId("play-by-play-log")).toBeVisible({ timeout: 10_000 });
  await expect(async () => {
    const entries = page.getByTestId("play-by-play-log").locator("[data-log-index]");
    const count_ = await entries.count();
    expect(count_).toBeGreaterThanOrEqual(count);
  }).toPass({ timeout, intervals: [500, 1000, 1000] });
}

/**
 * Returns a deterministic signature from the first five historical log lines.
 */
export async function captureGameSignature(
  page: Page,
  minLines = 5,
  logTimeout = 60_000,
): Promise<string> {
  await waitForLogLines(page, minLines, logTimeout);
  const logEl = page.getByTestId("play-by-play-log");
  const parts = await Promise.all(
    [0, 1, 2, 3, 4].map(async (i) => {
      const entry = logEl.locator(`[data-log-index="${i}"]`);
      return (await entry.textContent()) ?? "";
    }),
  );
  return parts.join("|");
}

export async function assertFieldAndLogVisible(page: Page): Promise<void> {
  const field = page.getByTestId("field-view");
  const scoreboard = page.getByTestId("broadcast-scorebug");

  await expect(field).toBeVisible();
  await expect(scoreboard).toBeVisible();

  const fieldBox = await field.boundingBox();
  expect(fieldBox).not.toBeNull();
  expect(fieldBox!.width).toBeGreaterThan(50);
  expect(fieldBox!.height).toBeGreaterThan(50);

  const scoreBox = await scoreboard.boundingBox();
  expect(scoreBox).not.toBeNull();
  expect(scoreBox!.width).toBeGreaterThan(50);
}

export async function disableAnimations(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0ms !important;
        animation-delay: 0ms !important;
        transition-duration: 0ms !important;
        transition-delay: 0ms !important;
      }
    `,
  });
}

/**
 * Ensures visible gameplay surfaces do not leak raw custom team IDs.
 */
export async function expectNoRawIdsVisible(page: Page): Promise<void> {
  const RAW_ID_PATTERN = /custom:|ct_[a-z0-9]/i;

  const scoreboardText = await gameScore(page).textContent();
  const table = page.getByTestId("game-details").getByTestId("score-table");
  if (await table.isVisible()) expect(await table.textContent()).not.toMatch(RAW_ID_PATTERN);
  expect(scoreboardText ?? "").not.toMatch(RAW_ID_PATTERN);

  const logEl = page.getByTestId("play-by-play-log");
  if (await logEl.isVisible()) {
    const logText = await logEl.textContent();
    expect(logText ?? "").not.toMatch(RAW_ID_PATTERN);
  }

  const playsOnly = page.getByRole("button", { name: "Show plays only" });
  if (await playsOnly.isVisible()) await playsOnly.click();
  const linesEl = page.getByTestId("play-lines");
  if (await linesEl.isVisible()) {
    const linesText = await linesEl.textContent();
    expect(linesText ?? "").not.toMatch(RAW_ID_PATTERN);
  }
}

export async function computeSaveSignature(
  page: Page,
  header: unknown,
  events: unknown[],
): Promise<string> {
  return page.evaluate(
    ([h, ev]) => {
      const RXDB_EXPORT_KEY = "ballgame:rxdb:v1";
      let hash = 0x811c9dc5;
      const str = RXDB_EXPORT_KEY + JSON.stringify({ header: h, events: ev });
      for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
      return hash.toString(16).padStart(8, "0");
    },
    [header, events] as const,
  );
}

export async function computeTeamsSignature(page: Page, payload: unknown): Promise<string> {
  return page.evaluate((p) => {
    const TEAMS_EXPORT_KEY = "ballgame:teams:v1";
    let hash = 0x811c9dc5;
    const str = TEAMS_EXPORT_KEY + JSON.stringify(p);
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  }, payload);
}

export async function pauseGame(page: Page): Promise<void> {
  const btn = playbackButton(page);
  await btn.waitFor({ state: "visible", timeout: 10_000 });
  const label = await btn.getAttribute("aria-label");
  if (label !== "Resume" && label !== "Resume game") {
    await page.keyboard.press("Shift");
    await btn.click();
    await expect(btn).toHaveAttribute("aria-label", /^Resume(?: game)?$/, { timeout: 5_000 });
  }
}

export async function resumeGame(page: Page): Promise<void> {
  const btn = playbackButton(page);
  await btn.waitFor({ state: "visible", timeout: 10_000 });
  const label = await btn.getAttribute("aria-label");
  if (label !== "Pause" && label !== "Pause game") {
    await page.keyboard.press("Shift");
    await btn.click();
    await expect(btn).toHaveAttribute("aria-label", /^Pause(?: game)?$/, { timeout: 5_000 });
  }
}
