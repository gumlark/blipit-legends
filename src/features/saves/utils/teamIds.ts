import { appLog } from "@shared/utils/logger";

import { teamsCollection } from "@storage/db";

/**
 * The teams on this device, archived ones too. An old save can need them to say who plays. Null
 * when they couldn't be read.
 */
export type TeamIds = ReadonlySet<string> | null;

export const readTeamIds = async (): Promise<TeamIds> => {
  try {
    const teams = await (await teamsCollection()).find().exec();
    return new Set(teams.map(({ id }) => id));
  } catch (err) {
    appLog.warn("[readTeamIds] could not read the teams:", err);
    return null;
  }
};
