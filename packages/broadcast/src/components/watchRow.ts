import type { MoreChoice } from "./props";
import type { BroadcastSettings, Watching } from "./settings";
import { chooseWatching, WATCH_OPTIONS } from "./settings";

const NOTES = {
  tv: "Follow the broadcast cameras",
  seat: "Look around from a seat in the park",
  eyes: "Follow the play through their eyes",
};

interface Options {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
  onSeated: () => void;
  onEyes: () => void;
}

const viewpoints = WATCH_OPTIONS.filter(
  (option): option is { value: Exclude<Watching, "radio">; label: string } =>
    option.value !== "radio",
);

/** Television viewpoints. The game view switch is the only way to select Radio. */
export const watchRow = ({ settings, onChange, onSeated, onEyes }: Options): MoreChoice => ({
  kind: "choice",
  id: "watch",
  icon: "watch",
  label: "Watch from",
  note: settings.watching === "radio" ? "" : NOTES[settings.watching],
  value: settings.watching,
  options: viewpoints,
  onChange: (value) => {
    const option = viewpoints.find((item) => item.value === value);
    if (!option) return;
    onChange(chooseWatching(settings, option.value));
    if (value === "seat") onSeated();
    if (value === "eyes") onEyes();
  },
});
