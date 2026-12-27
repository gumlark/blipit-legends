import "./features/gameplay/physicsTrial";
import { installIdentity } from "./shared/utils/installation";
import { PROFILE_LOCK, undoInterruptedSwitch } from "./storage/progressProfile";

async function start() {
  undoInterruptedSwitch();
  await import("./startGame");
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
void boot().catch(() => {
  const root = document.getElementById("game")!;
  root.textContent =
    "Legends could not open. Reload to try again. Your progress has not been cleared.";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Reload";
  retry.onclick = () => window.location.reload();
  root.append(retry);
});
