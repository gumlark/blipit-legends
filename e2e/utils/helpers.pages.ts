import { test as base } from "@playwright/test";

// Each test gets a fresh context. Installing the offline game in every one would download
// Rapier even to read a menu. Opening a game still loads the real physics module on demand.
export const pageTest = base.extend({ serviceWorkers: "block" });

// For navigation and forms that pass through the editor. Save Data leaves the editor's
// drawings in place until the player asks for 3D. Keep the same preference across tabs.
export const formTest = pageTest.extend({
  context: async ({ context }, use) => {
    await context.addInitScript(() => {
      const connection =
        "connection" in navigator && navigator.connection instanceof EventTarget
          ? navigator.connection
          : new EventTarget();
      Object.defineProperty(connection, "saveData", { value: true });
      Object.defineProperty(navigator, "connection", { value: connection });
    });
    await use(context);
  },
});
