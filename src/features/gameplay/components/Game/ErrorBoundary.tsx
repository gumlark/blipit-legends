import * as React from "react";

import { ErrorScreen } from "@gumlark/blipit-components/game/ErrorScreen";
import { reportError } from "@shared/utils/reportErrors";
import {
  buildIssueUrl,
  buildReportEmailUrl,
  CONTACT_EMAIL,
  describeReport,
} from "@shared/utils/reportLinks";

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

const clearGameStorage = () => {
  try {
    GAME_LS_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
  try {
    indexedDB.deleteDatabase("ballgame");
  } catch {
    // ignore
  }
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
  message: string;
  isChunkLoad: boolean;
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = { hasError: false, message: "", isChunkLoad: false };

  static getDerivedStateFromError(err: unknown): State {
    return {
      hasError: true,
      // Some code sets a message that is not text.
      message: String(err instanceof Error ? err.message : err),
      isChunkLoad: isChunkLoadError(err),
    };
  }

  componentDidCatch(err: unknown): void {
    reportError(err, true);
  }

  handleReset = () => {
    clearGameStorage();
    window.location.reload();
  };

  handleReload = () => {
    window.location.reload();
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

    const { message, isChunkLoad } = this.state;
    // Direct links: the contact page is a separate download, which may be what failed.
    const details = describeReport({ source: "error-boundary", error: message });
    const issueUrl = buildIssueUrl("bug_report.yml", details);
    const emailUrl = buildReportEmailUrl(details);

    return (
      <ErrorScreen
        message={message}
        isChunkLoad={isChunkLoad}
        contactEmail={CONTACT_EMAIL}
        issueUrl={issueUrl}
        emailUrl={emailUrl}
        onReload={this.handleReload}
        onHardReload={this.handleHardReload}
        onReset={this.handleReset}
      />
    );
  }
}
