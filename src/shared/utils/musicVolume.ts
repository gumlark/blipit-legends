/** The former Alert control also governed music. Copy it once, including an intentional mute. */
function readLevel(key: string): number | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function getInitialMusicVolume(): number {
  const current = readLevel("musicVolume");
  if (current !== null) return Math.max(0, Math.min(1, current));
  const alerts = readLevel("alertVolume");
  const level = alerts !== null && alerts >= 0 && alerts <= 1 ? alerts : 1;
  try {
    localStorage.setItem("musicVolume", JSON.stringify(level));
  } catch {
    // Storage may be readable but full. Keep using the player's original level.
  }
  return level;
}

/** Help and the game share the last audible level across tabs and reloads. */
export function getMusicVolumeBeforeMute(): number {
  const saved = readLevel("musicVolumeBeforeMute");
  return saved !== null && saved > 0 && saved <= 1 ? saved : 1;
}
