import * as React from "react";

import { TextButton } from "../shared.styles";
import { Cover, Held } from "./styles";

/** Stands in the picture's place while the floating window has it. */
const PoppedOut: React.FunctionComponent<{ onBringBack: () => void }> = ({ onBringBack }) => (
  <Cover data-testid="broadcast-popped-out">
    <p role="status">Playing in the pop-out window</p>
    <TextButton type="button" onClick={onBringBack}>
      Bring it back
    </TextButton>
  </Cover>
);

interface FieldProps {
  away: boolean;
  onBringBack: () => void;
  children: React.ReactNode;
}

/** Radio's field. It stays on the page unseen meanwhile, because the window copies it. */
export const PoppableField: React.FunctionComponent<FieldProps> = ({
  away,
  onBringBack,
  children,
}) => (
  <Held $away={away}>
    <div inert={away}>{children}</div>
    {away && <PoppedOut onBringBack={onBringBack} />}
  </Held>
);

export default PoppedOut;
