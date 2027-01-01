import * as React from "react";

import Icon from "../Icon";
import type { MoreItem } from "../props";
import { ActionRow, List, Note, Words } from "./styles";

type Props = {
  items: readonly MoreItem[];
  /** Closes the panel, so what was asked for can be seen. */
  onClose: () => void;
};

const Action: React.FunctionComponent<{ item: MoreItem; onClose: () => void }> = ({
  item: { icon, label, note, onPress },
  onClose,
}) => {
  const press = () => {
    onClose();
    onPress?.();
  };
  return (
    <ActionRow type="button" onClick={press} disabled={!onPress}>
      <Icon name={icon} />
      <Words>
        {label}
        {note && <Note>{note}</Note>}
      </Words>
    </ActionRow>
  );
};

/** The one place for extras, so the bar over the picture never grows with them. */
const MorePanel: React.FunctionComponent<Props> = ({ items, onClose }) => (
  <List data-testid="broadcast-more">
    {items.map((item) => (
      <li key={item.id}>
        <Action item={item} onClose={onClose} />
      </li>
    ))}
  </List>
);

export default MorePanel;
