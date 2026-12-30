import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { type Block, study } from "./pickoffStudy";
const dir = process.argv[2];
if (!dir) throw Error("Supply the folder of paired game blocks");
const blocks: Block[] = readdirSync(dir)
  .filter((file) => /^block-\d+\.json$/.test(file))
  .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")));
process.stdout.write(JSON.stringify(study(blocks)) + "\n");
