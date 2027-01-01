import { watchForInstall } from "./shared/utils/install";
import { installIdentity } from "./shared/utils/installation";
import { showStagingBanner } from "./shared/utils/stagingBanner";
import { holdProfile, undoInterruptedSwitch } from "./storage/progressProfile";

/** Both in index.html, which can try again or say it even when this file fails to load. */
declare function itCouldNotOpen(): void;
declare function itOpened(): void;

async function start() {
  undoInterruptedSwitch();
  await import("./startGame");
  itOpened();
}

installIdentity();
showStagingBanner();
watchForInstall();
void holdProfile(start).catch(() => itCouldNotOpen());
