// Included only in the future apex build. Keep the old origin's storage context.
// Each launch needs a fresh check, even if an earlier transfer succeeded.

// The staging copy of the page leads to the staging game, so a try there never touches real saves.
if (window.location.hostname === "staging.blipit.net") {
  window.addEventListener("DOMContentLoaded", () => {
    for (const link of document.querySelectorAll('a[href^="https://legends.blipit.net"]'))
      link.href = link.href.replace("//legends.", "//staging.legends.");
  });
}

if (
  ["https://blipit.net", "https://staging.blipit.net"].includes(window.location.origin) &&
  window.location.pathname === "/" &&
  (window.navigator.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches)
) {
  document.documentElement.dataset.redirecting = "true";
  window.location.replace("/recover/#installed");
}
