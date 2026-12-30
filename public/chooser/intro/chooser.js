import { createAnalytics } from "./analytics.js";
// No provider or permission callback. The chooser never sends or stores events.
if (!document.documentElement.dataset.redirecting)
    observeChooser();
function observeChooser() {
    const track = createAnalytics({ app: "root" });
    const intro = document.querySelector("#intro");
    function showChooser() {
        if (document.hidden || intro.open)
            return;
        document.removeEventListener("visibilitychange", showChooser);
        intro.removeEventListener("close", showChooser);
        track("screen_viewed", { screen: "home" });
    }
    document.addEventListener("visibilitychange", showChooser);
    intro.addEventListener("close", showChooser);
    showChooser();
    // Native click covers both keyboard and touch. Never inspect the URL or link text.
    for (const link of ["legends", "dynasty"]) {
        const card = document.querySelector(`.blipit-card[data-game="${link}"] a.blipit-action`);
        card?.addEventListener("click", () => track("link_clicked", { link }));
    }
}
