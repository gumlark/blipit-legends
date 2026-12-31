import * as React from "react";

import { SrOnly } from "@blipit/broadcast/components/shared.styles";

import { Aside, Choice, Detail, Face, Group, People, Title, Who } from "./listStyles";

export interface Person {
  id: string;
  name: string;
  /** A few words below the name, like "Catcher". */
  detail: string;
  /** At the end of the row, like a shirt number, each on a line of its own. */
  aside: readonly string[];
  /** Only to look at: the name is beside it. */
  face: React.ReactNode;
}

export interface PlayerGroup {
  title: string;
  people: readonly Person[];
}

interface Props {
  groups: readonly PlayerGroup[];
  chosen: string;
  onChoose: (id: string, tap: React.MouseEvent) => void;
  /** For whoever puts the focus on the one who is chosen. */
  chosenRef?: React.Ref<HTMLButtonElement>;
}

/** Everybody to choose from, with faces, under a heading for each part of the team. */
const PlayerList: React.FunctionComponent<Props> = ({ groups, chosen, onChoose, chosenRef }) => {
  const id = React.useId();
  return groups
    .filter(({ people }) => people.length > 0)
    .map(({ title, people }) => (
      <Group key={title}>
        <Title id={`${id}-${title}`}>{title}</Title>
        <People aria-labelledby={`${id}-${title}`}>
          {people.map((one) => (
            <li key={one.id}>
              <Choice
                type="button"
                ref={one.id === chosen ? chosenRef : undefined}
                aria-current={one.id === chosen ? "true" : undefined}
                onClick={(tap) => onChoose(one.id, tap)}
                data-testid="player-choice"
              >
                <Face aria-hidden="true">{one.face}</Face>
                <Who>
                  {one.name}
                  <SrOnly>, </SrOnly>
                  <Detail>{one.detail}</Detail>
                </Who>
                <Aside>
                  {one.aside.map((line) => (
                    <React.Fragment key={line}>
                      <SrOnly>, </SrOnly>
                      <span>{line}</span>
                    </React.Fragment>
                  ))}
                </Aside>
              </Choice>
            </li>
          ))}
        </People>
      </Group>
    ));
};

export default PlayerList;
