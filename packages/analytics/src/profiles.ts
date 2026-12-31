// Only a reviewed deployment can enter profile mode. Once launched, retain
// this mode even on rollback: old IDs can still link to existing profiles.
type Rollout = { checkedAt?: number; chooserDisclosed?: boolean };
const rollout = (): Rollout | undefined => undefined;

export function profilesEnabled(checkedAt = rollout()?.checkedAt): boolean {
  if (checkedAt === undefined || !Number.isSafeInteger(checkedAt)) return false;
  const age = Date.now() - checkedAt;
  return age >= 0 && age < 48 * 60 * 60 * 1000;
}

export const requiresClearance = () => rollout() !== undefined;
export const chooserDisclosed = () => rollout()?.chooserDisclosed === true;
