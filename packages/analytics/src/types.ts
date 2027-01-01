export type VisitEvent = {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown> & { $session_id: string; $pathname: string };
};

/** Shared contract between the game, help site and SDK. */
export interface Reporter {
  (name: string, params: object, page: string): void;
  attach: (capture: (event: VisitEvent) => void) => void;
  waitForPage?: (path: string) => void;
  onProfileChange?: () => void;
  setOfflineCounts?: (enabled: boolean) => void;
  offlineGrant?: () =>
    | { browserId: string; revision: number; expiresAt: number; production: true; offline: true }
    | undefined;
  flushOffline?: () => void;
  purgeOffline?: () => void;
  onForget?: () => void;
  environment: "production" | "staging" | "preview";
  /** Test visits never load recording or Vercel Analytics. */
  isTest?: boolean;
  /** Recheck connectivity and browser privacy signals immediately before delivery. */
  canSend: () => boolean;
  /** Yes or no to recording, or off for all reporting. */
  answer?: "yes" | "no" | "off";
  setAnswer: (answer: "yes" | "no" | "off") => void;
  /** The shared cookie ID only, never the fallback tab ID. */
  browserProfileId?: () => string | undefined;
  /** Looks up the answer again, which another tab may have changed. */
  readAnswer: () => void;
  /** The random id of this tab's current visit. */
  readonly visit: string;
  /** Remains stable if the recorder rotates its session. */
  readonly tabId: string;
  follow: (visit: string) => void;
  /** A new tab id also starts a fresh session. Ordinary recorder session changes skip this. */
  onTabRollover?: (tabId: string) => void;
  project: { token: string; server: string };
}

export type Answer = NonNullable<Reporter["answer"]>;
export type VisitConfig = {
  host: string;
  project: Reporter["project"];
  version?: string;
  sha?: string;
  cleanup?: boolean;
  helpRoute?: string;
};
export type PageFilter = (event: {
  type: string;
  url: string;
}) => { type: "pageview"; url: string } | null;
declare global {
  interface Window {
    blipitReport?: Reporter;
    blipitVisitConfig?: VisitConfig;
  }
}
