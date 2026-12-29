import * as React from "react";

import CrashScreen from "@feat/gameplay/components/CrashScreen";
import { DEMO_SEED_DONE_KEY } from "@shared/hooks/useSeedDemoTeams";
import { type Crash, describeCrash, errorInWords, keepCrash } from "@shared/utils/crashReport";
import { appLog } from "@shared/utils/logger";
import { reportError } from "@shared/utils/reportErrors";
import {
  buildIssueUrl,
  buildReportEmailUrl,
  CONTACT_EMAIL,
  describeReport,
} from "@shared/utils/reportLinks";

import { deleteRawDatabases } from "@storage/rawIndexedDb";

const GAME_LS_KEYS = [
  "speed",
  "announcementVolume",
  "alertVolume",
  "musicVolume",
  "musicVolumeBeforeMute",
  "alertVolumeBeforeMute",
  "announcementVolumeBeforeMute",
  "managerMode",
  "strategy",
  "managedTeam",
];

/** Only after the player said so, twice. */
const eraseEverything = async (): Promise<void> => {
  try {
    await deleteRawDatabases();
  } catch (error: unknown) {
    appLog.error("[ErrorBoundary] could not erase the data:", error);
    throw error;
  }
  // Starting over includes the two teams that every new player gets.
  for (const key of [...GAME_LS_KEYS, DEMO_SEED_DONE_KEY]) localStorage.removeItem(key);
  // The page that was open may be about something that no longer exists.
  window.location.assign("/");
};

/** Returns true when the error is a dynamic-import / chunk-load failure. */
export function isChunkLoadError(err: unknown): boolean {
  if (err == null) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? (err.name ?? "") : "";
  return (
    name === "ChunkLoadError" ||
    /ChunkLoadError/.test(msg) ||
    /Loading chunk \d+ failed/.test(msg) ||
    /Failed to fetch dynamically imported module/.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /Unable to preload CSS/.test(msg)
  );
}

interface State {
  hasError: boolean;
  error: string;
  crash: Crash | null;
  isChunkLoad: boolean;
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = { hasError: false, error: "", crash: null, isChunkLoad: false };

  static getDerivedStateFromError(err: unknown): Partial<State> {
    return { hasError: true, error: errorInWords(err), isChunkLoad: isChunkLoadError(err) };
  }

  componentDidCatch(err: unknown, { componentStack }: React.ErrorInfo): void {
    reportError(err, true);
    const crash = describeCrash(err, componentStack);
    keepCrash(crash);
    this.setState({ crash });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleHome = () => {
    window.location.assign("/");
  };

  handleHardReload = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((r) => r.unregister()));
      }
    } catch {
      // ignore SW errors
    }
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore cache errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const { error, crash, isChunkLoad } = this.state;
    // Direct links: the contact page is a separate download, which may be what failed.
    const details = describeReport({ source: "error-boundary", error });

    return (
      <CrashScreen
        error={error}
        report={crash?.report ?? details}
        isChunkLoad={isChunkLoad}
        contactEmail={CONTACT_EMAIL}
        issueUrl={buildIssueUrl("bug_report.yml", details)}
        emailUrl={buildReportEmailUrl(details)}
        onReload={this.handleReload}
        onHome={this.handleHome}
        onDownloadAgain={this.handleHardReload}
        onErase={eraseEverything}
      />
    );
  }
}
