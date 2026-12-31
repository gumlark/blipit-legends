import { identity } from "./Selection";

interface Hit {
  key: string;
  target: string;
  onBase?: string;
  player: boolean;
  distance: number;
}

function detail(target: EventTarget | null, distance = 0): Hit | undefined {
  const node = target instanceof Element ? target.closest<SVGElement>("[data-detail]") : null;
  if (!node?.dataset.detail) return;
  const { detail: key, team, playerId, onBase } = node.dataset;
  return {
    key,
    target: identity(key, team, playerId),
    onBase,
    player: team !== undefined,
    distance,
  };
}

/** Target the symbol, not the little line joining it to the bag. Read geometry
 * only on contact. The ball can have moved by the time a finger lifts. */
export function identify(
  field: HTMLElement,
  target: EventTarget | null,
  x: number,
  y: number,
  touch: boolean,
) {
  const direct = detail(target);
  if (!touch) return direct ? [direct] : [];
  const hits: Hit[] = [];
  for (const node of field.querySelectorAll<SVGElement>(
    '[data-marker] > circle:last-child, [data-marker] > path, [data-base], [data-detail="home"]',
  )) {
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const distance = Math.hypot(x - box.left - box.width / 2, y - box.top - box.height / 2);
    const hit = detail(node, distance);
    if (hit && distance <= Math.max(22, box.width / 2)) hits.push(hit);
  }
  // At phone scale a fingertip can cover the plate, catcher and hitter at
  // once. Present nearby alternatives together instead of guessing the winner.
  // A triangle sitting on a bag and the white bag share a centre. Prioritize
  // the player even when the bounding box differs by a fraction of a pixel.
  hits.sort((a, b) => a.distance - (a.onBase ? 2 : 0) - (b.distance - (b.onBase ? 2 : 0)));
  const closest = hits[0];
  const nearby = closest ? hits.filter((hit) => hit.distance <= closest.distance + 8) : [];
  if (direct && !nearby.some((hit) => hit.target === direct.target)) {
    if (!nearby.length || (direct.key !== "grass" && direct.key !== "dirt")) nearby.push(direct);
  }
  return nearby;
}
