import * as React from "react";

import { type FullscreenState, useFullscreen as useSharedFullscreen } from "@gumlark/blipit-tv";
import { appLog } from "@shared/utils/logger";
export type { FullscreenState } from "@gumlark/blipit-tv";
const report = (message: string, reason: unknown) => appLog.warn(message, reason);
export const useFullscreen = (stageRef: React.RefObject<HTMLElement | null>): FullscreenState =>
  useSharedFullscreen(stageRef, report);
