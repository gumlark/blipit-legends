import * as React from "react";

import {
  ChoiceField,
  PageList,
  SegmentField,
  SelectField,
  SwitchField,
} from "@blipit/broadcast/components/panel/fields";
import PanelHeading from "@blipit/broadcast/components/panel/PanelHeading";
import { Note } from "@blipit/broadcast/components/panel/styles";
import { usePages } from "@blipit/broadcast/components/panel/usePages";
import { labelOf, QUALITY_OPTIONS } from "@blipit/broadcast/components/settings";

import type { TeamWithRoster } from "@storage/types";

import type { BattingSettings } from "../../hooks/usePracticeSettings";
import { handOf, handOptions } from "../../utils/picks";
import { HEIGHTS, LEVEL_OPTIONS } from "../../utils/words";
import BattingHelp from "./BattingHelp";
import PictureAndSound from "./PictureAndSound";
import { GoOn, Leave, Loading, Sheet } from "./styles";

const WAYS = [
  { value: true, label: "Flick" },
  { value: false, label: "Tap" },
];
const TITLES = { help: "Batting help", shared: "Picture and sound" } as const;

interface Props {
  /** The picture and sound settings of the 3D game. */
  shared: React.ComponentProps<typeof PictureAndSound>;
  /** A lost picture and another quality both need a new one. */
  isLoading: boolean;
  team: TeamWithRoster;
  settings: BattingSettings;
  update: (patch: Partial<BattingSettings>) => void;
  hasKeyboard: boolean;
  /** Not when the header's menu paused it: that closes when the focus goes elsewhere. */
  takesFocus: boolean;
  /** What somebody came to change, or the button to go on. */
  startsAt: "menu" | "level" | false;
  onResume: () => void;
  onLeave: () => void;
}

/** The practice's own rows, in the panel that the 3D game has for its settings. */
const PauseMenu: React.FunctionComponent<Props> = (props) => {
  const {
    shared,
    isLoading,
    team,
    settings,
    update,
    hasKeyboard,
    takesFocus,
    startsAt,
    onResume,
    onLeave,
  } = props;
  const sheet = React.useRef<HTMLElement>(null);
  const { page, setPage, backRef } = usePages<keyof typeof TITLES>(sheet);
  const [focusesFirst] = React.useState(takesFocus);
  const [first] = React.useState(startsAt);
  const goOn = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!focusesFirst) return;
    const level = sheet.current?.querySelector<HTMLElement>("[data-testid=practice-level]");
    (first === "level" && level ? level : goOn.current)?.focus({ preventScroll: true });
  }, [focusesFirst, first]);
  const { quality, renderScale } = shared.settings;
  const title = page ? TITLES[page] : "Paused";
  const escape = React.useRef(onResume);
  escape.current = page ? () => setPage(null) : onResume;
  React.useEffect(() => {
    // Also after a click beside the buttons, which takes the focus out of the menu.
    const onKeyDown = (event: KeyboardEvent) => {
      const { target } = event;
      const isElsewhere = target instanceof Element && target.closest("header, footer, dialog");
      const isMine = target instanceof Node && sheet.current?.contains(target);
      if (event.key !== "Escape" || event.defaultPrevented || (isElsewhere && !isMine)) return;
      // Full screen would end with the same press.
      event.preventDefault();
      escape.current();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);
  return (
    <Sheet ref={sheet} data-tool data-testid="practice-pause" aria-label={title}>
      <PanelHeading
        title={title}
        back={
          page
            ? { label: "Back to the pause menu", onClick: () => setPage(null), ref: backRef }
            : null
        }
        close={{ label: "Close and play", onClick: onResume }}
      />
      <Loading role="status">{isLoading && "The picture is loading…"}</Loading>
      {page === "help" && (
        <BattingHelp settings={settings} update={update} hasKeyboard={hasKeyboard} />
      )}
      {page === "shared" && <PictureAndSound {...shared} />}
      {!page && (
        <>
          <GoOn ref={goOn} type="button" onClick={onResume}>
            Go on
          </GoOn>
          <SelectField
            label="Level"
            data-testid="practice-level"
            value={settings.level}
            options={LEVEL_OPTIONS}
            onChange={(level) => update({ level })}
          />
          <SwitchField
            label="Go up a level when you hit well"
            checked={settings.climbs}
            onChange={(climbs) => update({ climbs })}
          />
          <SelectField
            label="Pitcher throws"
            data-testid="practice-throws"
            value={handOf(team, settings.throws)}
            options={handOptions(team)}
            onChange={(throws) => update({ throws })}
          />
          <Note as="h3">How you swing</Note>
          <SegmentField
            label="How you swing"
            value={settings.flicks}
            options={WAYS}
            onChange={(flicks) => update({ flicks })}
          />
          {settings.flicks ? (
            <Note>
              Flick up as you swing for fly balls, or down for grounders. The farther you flick, the
              steeper the swing. A plain tap swings straight.
            </Note>
          ) : (
            <ChoiceField
              label="Every tap swings"
              value={settings.height}
              options={HEIGHTS}
              onChange={(height) => update({ height })}
            />
          )}
          <PageList
            pages={[
              { name: "help", title: TITLES.help, now: "Timing, strike zone, meters" },
              {
                name: "shared",
                title: TITLES.shared,
                now: `${labelOf(QUALITY_OPTIONS, quality)}, ${renderScale}%`,
              },
            ]}
            onPage={setPage}
          />
          <Leave type="button" onClick={onLeave}>
            Choose another player
          </Leave>
        </>
      )}
    </Sheet>
  );
};

export default PauseMenu;
