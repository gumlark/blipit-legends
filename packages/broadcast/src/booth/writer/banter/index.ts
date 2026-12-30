import BOOTH from "./booth.ink?raw";
import CRAFT from "./craft.ink?raw";
import MOODS from "./moods.ink?raw";
import type { Exchange } from "./parse";
import { parseBanter } from "./parse";
import PLAYOFFS from "./playoffs.ink?raw";
import REACTIONS from "./reactions.ink?raw";
import STORIES from "./stories.ink?raw";

export const BANTER: readonly Exchange[] = [
  BOOTH,
  CRAFT,
  MOODS,
  PLAYOFFS,
  REACTIONS,
  STORIES,
].flatMap(parseBanter);
