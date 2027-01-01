import "@gumlark/blipit-components/staging.css";

import { createStagingBanner } from "@gumlark/blipit-components/staging";

import { isStagingHost } from "./installation";

/** Call once before the game or recovery page starts. */
export function showStagingBanner(hostname = location.hostname) {
  const isNext = hostname === "next.blipit.net";
  if (!isNext && !isStagingHost(hostname)) return;
  const { element, setSignIn } = createStagingBanner(document);
  if (isNext) element.textContent = "Next · Work in progress. Test saves stay on this site.";
  document.body.prepend(element);
  let checking = false;
  let needsLogin = false;

  // The installed game can still open offline after its Vercel session expires.
  // Check a network-only file and never follow a redirect to the login service.
  const check = async () => {
    if (checking || document.hidden || !navigator.onLine) return;
    checking = true;
    try {
      const result = await fetch("/version.json", {
        credentials: "same-origin",
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
      if (!element.isConnected) return;
      if (result.type === "opaqueredirect" || result.status === 401 || result.status === 403) {
        if (!needsLogin) setSignIn("/staging-sign-in.html?at=" + Date.now());
        needsLogin = true;
      } else if (result.ok && needsLogin) {
        setSignIn(null);
        needsLogin = false;
        // Use the normal update prompt. Never reload a game or a recovery in progress.
        const registration = await navigator.serviceWorker?.getRegistration();
        await registration?.update();
      }
    } catch {
      // A timeout, lost connection or failed worker update cannot establish login state.
    } finally {
      checking = false;
    }
  };

  void check();
  window.addEventListener("focus", check);
  window.addEventListener("online", check);
  document.addEventListener("visibilitychange", check);
  const timer = window.setInterval(check, 60 * 60 * 1000);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", check);
    window.removeEventListener("online", check);
    document.removeEventListener("visibilitychange", check);
    element.remove();
  };
}
