import * as React from "react";

import CrashScreen from "@feat/gameplay/components/CrashScreen";
import { openRoute } from "@shared/utils/analytics";
import { describeCrash, errorInWords, keepCrash } from "@shared/utils/crashReport";
import { releaseOnline } from "@shared/utils/release";
import { reportError } from "@shared/utils/reportErrors";
import {
  buildIssueUrl,
  buildReportEmailUrl,
  CONTACT_EMAIL,
  describeReport,
} from "@shared/utils/reportLinks";

/** Not everything that gets thrown is an error, or can be turned into text. */
const wordsOf = (err: unknown): string => {
  try {
    return String(err instanceof Error ? err.message : err);
  } catch {
    return "";
  }
};

/** Returns true when the error is a dynamic-import / chunk-load failure. */
export function isChunkLoadError(err: unknown): boolean {
  if (err == null) return false;
  const msg = wordsOf(err);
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
  report: string | null;
  /** The report is still there after a reload. */
  isKept: boolean;
  isChunkLoad: boolean;
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = { hasError: false, error: "", report: null, isKept: false, isChunkLoad: false };

  static getDerivedStateFromError(err: unknown): Partial<State> {
    return { hasError: true, error: errorInWords(err), isChunkLoad: isChunkLoadError(err) };
  }

  componentDidCatch(err: unknown, { componentStack }: React.ErrorInfo): void {
    // An error in here would leave an empty page.
    try {
      reportError(err, true);
      const { at, report } = describeCrash(err, componentStack);
      this.setState({ report, isKept: keepCrash({ at, report }) });
    } catch {
      // The page still shows, with a shorter report.
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleHome = () => {
    window.location.assign("/");
  };

  /** Says whether it could: offline, the copy on this device is the only one. */
  handleHardReload = async (): Promise<boolean> => {
    if (!(await releaseOnline())) return false;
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
    return true;
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const { error, report, isKept, isChunkLoad } = this.state;
    // Direct links: the contact page is a separate download, which may be what failed.
    const details = describeReport({ source: "error-boundary", page: openRoute(), error });

    return (
      <CrashScreen
        error={error}
        report={report ?? details}
        isKept={isKept}
        isChunkLoad={isChunkLoad}
        contactEmail={CONTACT_EMAIL}
        issueUrl={buildIssueUrl("bug_report.yml", details)}
        emailUrl={buildReportEmailUrl(details)}
        onReload={this.handleReload}
        onHome={this.handleHome}
        onDownloadAgain={this.handleHardReload}
      />
    );
  }
}
