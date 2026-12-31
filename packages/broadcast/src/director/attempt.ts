import { appLog } from "@shared/utils/logger";

/**
 * The game waits for the picture, so a fault in how one play is shown or sounds must cost no more
 * than that: the play's outcome still becomes public and the next one still comes.
 */
export const attempt = <T>(what: string, work: () => T): T | null => {
  try {
    return work();
  } catch (error) {
    appLog.error(`[broadcast] ${what} failed:`, error);
    return null;
  }
};
