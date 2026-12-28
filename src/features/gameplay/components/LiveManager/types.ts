import type * as React from "react";

/** A call for the presented pitch. The handler must recheck legality at dispatch. */
export type ManagerCall = {
  id: string;
  label: string;
  onChoose: () => void;
  /** An unavailable call stays visible, with this reason. */
  reason?: string;
  /** What can be combined with this call or what it replaces. */
  hint?: string;
  primary?: boolean;
  selected?: boolean;
  state?: "queued" | "applied" | "default";
  confirm?: { title: string; detail: string; action: string };
};

export type ManagerTab = "calls" | "lineup" | "settings";

export type LiveManagerProps = {
  team: string;
  role: "bat" | "field" | "watch";
  score: string;
  inning: string;
  count: string;
  bases: string;
  headline: string;
  calls: readonly ManagerCall[];
  note?: string;
  status?: string;
  lineup: React.ReactNode;
  lineupCalls?: readonly ManagerCall[];
  settings: React.ReactNode;
  held: boolean;
  onHoldChange: (held: boolean) => void;
  /** An independent hold during confirmation and help. */
  onConfirmChange: (open: boolean) => void;
  onClose: () => void;
  waiting?: string;
  onFinishPlay?: () => void;
  backToQuestion?: string;
  initialTab?: ManagerTab;
  broadcast?: boolean;
  /** Shares the broadcast's Keyboard shortcuts preference. */
  shortcuts?: boolean;
};
