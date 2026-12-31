export const openContext = (): AudioContext | null => {
  const Constructor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) return null;
  try {
    return new Constructor({ latencyHint: "interactive" });
  } catch {
    return null;
  }
};
