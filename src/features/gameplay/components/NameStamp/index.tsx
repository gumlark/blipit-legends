import * as React from "react";

import { NameStamp as SportStamp } from "@gumlark/blipit-components/game/Home/NameStamp";
export default function NameStamp({ $large = false }: { $large?: boolean }) {
  return <SportStamp large={$large} name="BlipIt Baseball Legends" src="/images/logo.svg" />;
}
