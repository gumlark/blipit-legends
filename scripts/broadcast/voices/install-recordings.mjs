import { copyVoices } from "@gumlark/blipit-voices/build";
import lines from "@gumlark/blipit-voices-baseball";
import extras from "@gumlark/blipit-voices-baseball-extra";
import names from "@gumlark/blipit-voices-baseball-names";
import { createHash } from "node:crypto";
import { readFile, unlink } from "node:fs/promises";

// Keep the original addresses so installed games can reuse saved recordings.
const booth = new URL("../../../public/broadcast/booth/", import.meta.url);
const { unused } = await copyVoices({
  packs: [lines, names, extras],
  to: booth,
});
// A checkout upgraded from 1.0.1 may still have Walt's retired credit.
// Remove only that exact generated copy after the corrected take is installed.
const retired = "6b6e6e494786.mp3";
if (unused.length === 1 && unused[0] === retired) {
  const digest = async (name) =>
    createHash("sha256")
      .update(await readFile(new URL(name, booth)))
      .digest("hex");
  if (
    (await digest(retired)) ===
      "6b6e6e4947864fea3b5f721b3afe4909f8cdcea3ea7168f2c530a781dc23d5d6" &&
    (await digest("f7e3f7a21a22.mp3")) ===
      "f7e3f7a21a2296de773050190089c68e965162324b9df050ed1eb870acd5a472"
  ) {
    await unlink(new URL(retired, booth));
    unused.pop();
  }
}
if (unused.length) {
  throw new Error("Unexpected local recordings in public/broadcast/booth: " + unused.join(", "));
}
