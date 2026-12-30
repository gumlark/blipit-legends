import * as React from "react";

import { type Contact, MIDDLE, type Part } from "../../utils/contact";
import { ON_TIME } from "../../utils/ladder";
import { Column, Ends, Mark, Names, Panel, Scale, Zone } from "./styles";

/** Seconds early or late at either end of the bar. */
const BAR = 0.035;
const percent = (share: number) => `${50 + 50 * Math.max(-1, Math.min(1, share))}%`;
const zone = (half: number) => ({ from: percent(-half), to: percent(half) });
const TIMELY = zone(ON_TIME / BAR);
const SQUARE = zone(MIDDLE);

interface TimingProps {
  /** Seconds. Below zero the swing came before the ball. */
  off: number;
  isGood: boolean;
}

/** When the bat came. The words beside it say the same, so screen readers skip it. */
export const TimingMeter: React.FunctionComponent<TimingProps> = ({ off, isGood }) => (
  <div aria-hidden="true" data-testid="timing-meter">
    <Scale $way="across">
      <Zone $isGood={isGood} style={{ left: TIMELY.from, right: TIMELY.from }} />
      <Mark $way="across" style={{ left: percent(off / BAR) }} />
    </Scale>
    <Ends>
      <span>Early</span>
      <span>On time</span>
      <span>Late</span>
    </Ends>
  </div>
);

const HEIGHTS: readonly { height: Part; name: string }[] = [
  { height: "top", name: "On top" },
  { height: "middle", name: "Middle" },
  { height: "under", name: "Under" },
];

interface ContactProps {
  contact: Contact;
  isGood: boolean;
  /** The side of the plate that the hitter leaves free. */
  side: "left" | "right";
  /** Room for the Swing button below. */
  isLifted: boolean;
  /** The words are beside it and not below. */
  isShort: boolean;
  hidden: boolean;
}

/** Where on the ball the bat met it, in the place that the hitter leaves free. */
export const ContactMeter: React.FunctionComponent<ContactProps> = (props) => {
  const { contact, isGood, side, isLifted, isShort, hidden } = props;
  return (
    <Panel
      aria-hidden="true"
      data-testid="contact-meter"
      data-height={contact.height}
      hidden={hidden}
      $side={side}
      $isLifted={isLifted}
      $isShort={isShort}
      $isGood={isGood}
    >
      Bat hit ball
      <Column>
        <Scale $way="up">
          <Zone $isGood={isGood} style={{ top: SQUARE.from, bottom: SQUARE.from }} />
          <Mark
            $way="up"
            $isOff={contact.height !== "middle"}
            style={{ top: percent(contact.low) }}
          />
        </Scale>
        <Names>
          {HEIGHTS.map(({ height, name }) => (
            <span key={height} data-is={height === contact.height || undefined}>
              {name}
            </span>
          ))}
        </Names>
      </Column>
    </Panel>
  );
};
