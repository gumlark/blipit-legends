import { installIdentity } from "./shared/utils/installation";
import { PROFILE_LOCK, undoInterruptedSwitch } from "./storage/progressProfile";

/** Both in index.html, which can try again or say it even when this file fails to load. */
declare function itCouldNotOpen(): void;
declare function itOpened(): void;

async function start() {
  undoInterruptedSwitch();
  await import("./startGame");
  itOpened();
}

async function boot() {
  if (!navigator.locks) return start();
  await navigator.locks.request(PROFILE_LOCK, { mode: "shared" }, async () => {
    let release: () => void;
    const closed = new Promise<void>((resolve) => {
      release = resolve;
    });
    window.addEventListener("pagehide", () => release(), { once: true });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) window.location.reload();
    });
    await start();
    await closed;
  });
}
installIdentity();
void boot().catch(() => itCouldNotOpen());
