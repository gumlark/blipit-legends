import "./watchErrors";
import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/latin-700.css";
import "./index.scss";

import * as React from "react";
import { createRoot } from "react-dom/client";

import { countFinishedGames } from "@feat/careerStats/utils/countFinishedGames";
import { followPitchNoteLink } from "@feat/gameplay/engineAdapter/pitchNoteLink";
import { moveOldGames } from "@feat/gameplay/utils/moveOldGames";
import { startRecordingIfAllowed } from "@feat/recording/recording";
import { reportFull } from "@feat/space/reportFull";
import StudioIntro from "@shared/components/StudioIntro";
import { theme } from "@shared/theme";
import { sendEvent } from "@shared/utils/analytics";
import { appLog } from "@shared/utils/logger";
import { titlePages } from "@shared/utils/pageTitles";
import { reportPages } from "@shared/utils/reportPages";
import { initSeed } from "@shared/utils/rng";
import { startWebAnalytics } from "@shared/utils/webAnalytics";
import { RouterProvider } from "react-router";
import { ThemeProvider } from "styled-components";

import { getDb } from "@storage/db";

import { router } from "./router";

followPitchNoteLink();
initSeed();
titlePages(router);
reportPages(router);
reportFull();
startRecordingIfAllowed();
window.addEventListener("appinstalled", () => sendEvent("app_installed"));
if (__IS_VERCEL_BUILD__) startWebAnalytics();

/** Whoever saved 3D for offline gets its newer files too, once the page has settled. */
const UPDATE_DELAY_MS = 15_000;
window.setTimeout(() => {
  void import("@blipit/broadcast/offline/offlineCopy")
    .then(({ refreshOffline }) => refreshOffline())
    .catch(() => undefined);
}, UPDATE_DELAY_MS);

/**
 * Convert snapshot saves and count any results that were still pending when the app closed.
 */
const MOVE_GAMES_DELAY_MS = 3_000;
window.setTimeout(() => {
  void moveOldGames().catch((err: unknown) => appLog.error("Could not move old games:", err));
  void getDb()
    .then(countFinishedGames)
    .catch((err: unknown) => appLog.error("Could not count finished games:", err));
}, MOVE_GAMES_DELAY_MS);

createRoot(document.getElementById("game")!).render(
  <ThemeProvider theme={theme}>
    <StudioIntro />
    <RouterProvider router={router} />
  </ThemeProvider>,
);
