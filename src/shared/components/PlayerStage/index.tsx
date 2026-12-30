import * as React from "react";

import { SrOnly } from "@blipit/broadcast/components/shared.styles";
import Icon from "@shared/components/Icon";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";

import ChooseWindow from "./ChooseWindow";
import type { PlayerGroup } from "./PlayerList";
import { Another, Card, Facts, Name, NameButton, Picture, Plate, Step, Words } from "./styles";

/** How somebody got to another player. */
export type ChosenBy = "arrow" | "window" | "list";

export interface Who {
  /** Whose id is among those in `groups`. */
  id: string;
  name: string;
  /** In one line, like "Catcher, #2, 1 of 26". */
  facts: string;
  /** More, where there is room for it. */
  wideFacts?: string;
  /** Everybody to choose from. */
  groups: readonly PlayerGroup[];
  onChoose: (id: string, by: ChosenBy) => void;
  /** Who comes before and after. Without one, that arrow does nothing. */
  previous?: { id: string; name: string };
  next?: { id: string; name: string };
  /** Takes the place of the next arrow, in words: an arrow alone must not make somebody new. */
  another?: { label: string; onClick: () => void };
}

interface Props {
  /** The large picture. It stays when `who` comes and goes, so it only loads once. */
  picture: React.ReactNode;
  /** Whoever is in the picture. Nobody while it shows something else. */
  who?: Who;
  "aria-label"?: string;
  "data-testid"?: string;
}

/** Says who is in the picture now, but not every letter while a name is typed. */
const Said: React.FunctionComponent<Pick<Who, "id" | "name" | "facts">> = ({ id, name, facts }) => {
  const [said, setSaid] = React.useState("");
  const last = React.useRef(id);
  React.useEffect(() => {
    if (last.current === id) return;
    last.current = id;
    setSaid(`${name}: ${facts}`);
  }, [id, name, facts]);
  return <SrOnly role="status">{said}</SrOnly>;
};

const NamePlate: React.FunctionComponent<Who> = ({
  id,
  name,
  facts,
  wideFacts = facts,
  groups,
  onChoose,
  previous,
  next,
  another,
}) => {
  // There the list is beside the picture all the time.
  const isDesktop = useMediaQuery(mq.desktop);
  const [isChoosing, setIsChoosing] = React.useState(false);
  // Turning a tablet and back must not open the window by itself.
  if (isDesktop && isChoosing) setIsChoosing(false);
  const previousRef = React.useRef<HTMLButtonElement>(null);
  const hasAnother = another !== undefined;
  const wentForward = React.useRef(false);
  React.useLayoutEffect(() => {
    // The arrow that had the focus is gone. Not to its replacement: a second press would add somebody.
    if (hasAnother && wentForward.current) previousRef.current?.focus();
    wentForward.current = false;
  }, [id, hasAnother]);
  const step = (where: "Previous" | "Next", to: Who["next"]) => (
    <Step
      type="button"
      ref={where === "Previous" ? previousRef : undefined}
      // Not `disabled`, which would take the focus away from whoever just got to the end.
      aria-disabled={!to}
      aria-label={to ? `${where}: ${to.name}` : `${where} player`}
      onClick={() => {
        if (!to) return;
        wentForward.current = where === "Next";
        onChoose(to.id, "arrow");
      }}
      $isForward={where === "Next"}
      data-testid={`${where.toLowerCase()}-player`}
    >
      <Icon name="back" size={24} />
    </Step>
  );
  return (
    <Plate>
      <Said id={id} name={name} facts={facts} />
      {step("Previous", previous)}
      {isDesktop ? (
        <Words>
          <Name>{name}</Name>
          <Facts>{wideFacts}</Facts>
        </Words>
      ) : (
        <NameButton
          type="button"
          aria-haspopup="dialog"
          onClick={() => setIsChoosing(true)}
          data-testid="choose-player"
        >
          <Words>
            <Name>{name}</Name>
            <SrOnly>, </SrOnly>
            <Facts>{facts}</Facts>
          </Words>
          <SrOnly>. Choose a player</SrOnly>
          <Icon name="back" size={18} />
        </NameButton>
      )}
      {another ? (
        <Another type="button" onClick={another.onClick} data-testid="custom-team-add-another">
          {another.label}
        </Another>
      ) : (
        step("Next", next)
      )}
      {isChoosing && (
        <ChooseWindow
          groups={groups}
          chosen={id}
          onChoose={(wanted) => {
            setIsChoosing(false);
            if (wanted !== id) onChoose(wanted, "window");
          }}
          onClose={() => setIsChoosing(false)}
        />
      )}
    </Plate>
  );
};

/**
 * One player: a large picture, and below it the name between two arrows. It knows nothing about any
 * sport. The page passes in the picture, the words and the faces.
 */
const PlayerStage: React.FunctionComponent<Props> = ({ picture, who, ...rest }) => (
  <Card {...rest} $framed={who !== undefined}>
    <Picture>{picture}</Picture>
    {who && <NamePlate {...who} />}
  </Card>
);

export default PlayerStage;
