import { expect, type Page } from "@playwright/test";

/** The player must deliberately move off Cancel, even when one question follows another. */
export async function answerQuestion(page: Page, title: string | RegExp, action: string) {
  const question = page.getByRole("alertdialog", { name: title, exact: true });
  await expect(question).toHaveAccessibleDescription(/\S/);
  await expect(question.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  // The window opens on Cancel; the other answer is one Tab further.
  if (action !== "Cancel") await page.keyboard.press("Tab");
  await expect(question.getByRole("button", { name: action, exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(question).toHaveCount(0);
}
