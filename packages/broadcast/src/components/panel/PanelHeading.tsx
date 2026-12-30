import * as React from "react";

import Icon from "../Icon";
import { IconButton } from "../shared.styles";
import { PanelHeader } from "./styles";

interface Way {
  label: string;
  onClick: () => void;
  ref?: React.Ref<HTMLButtonElement>;
}

interface Props {
  title: string;
  /** Stays in sight while the rows below it scroll. */
  stays?: boolean;
  /** Only on a second page. */
  back?: Way | null;
  close: Way;
}

/** What the panel is about, with the way back and the way out. */
const PanelHeading: React.FunctionComponent<Props> = ({ title, stays = true, back, close }) => (
  <PanelHeader $stays={stays}>
    {back && (
      <IconButton
        ref={back.ref}
        type="button"
        data-back
        onClick={back.onClick}
        aria-label={back.label}
      >
        <Icon name="back" />
      </IconButton>
    )}
    <h2>{title}</h2>
    <IconButton ref={close.ref} type="button" onClick={close.onClick} aria-label={close.label}>
      <Icon name="close" />
    </IconButton>
  </PanelHeader>
);

export default PanelHeading;
