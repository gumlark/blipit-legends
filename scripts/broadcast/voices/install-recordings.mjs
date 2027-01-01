import { copyVoices } from "@gumlark/blipit-voices/build";
import lines from "@gumlark/blipit-voices-baseball";
import extras from "@gumlark/blipit-voices-baseball-extra";
import names from "@gumlark/blipit-voices-baseball-names";

// Keep the original addresses so installed games can reuse saved recordings.
const { unused } = await copyVoices({
  packs: [lines, names, extras],
  to: new URL("../../../public/broadcast/booth/", import.meta.url),
});
if (unused.length) {
  throw new Error("Unexpected local recordings in public/broadcast/booth: " + unused.join(", "));
}
