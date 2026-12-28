interface Hit {
  key: string;
  distance: number;
}

const detail = (target: EventTarget | null) =>
  target instanceof Element ? target.closest("[data-detail]")?.getAttribute("data-detail") : null;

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
    const key = detail(node);
    if (!key) continue;
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const distance = Math.hypot(x - box.left - box.width / 2, y - box.top - box.height / 2);
    if (distance <= Math.max(22, box.width / 2)) hits.push({ key, distance });
  }
  // At phone scale a fingertip can cover the plate, catcher and hitter at
  // once. Present nearby alternatives together instead of guessing the winner.
  hits.sort((a, b) => a.distance - b.distance);
  const closest = hits[0];
  const nearby = closest
    ? hits.filter((hit) => hit.distance <= closest.distance + 8).map((hit) => hit.key)
    : [];
  if (direct && !nearby.includes(direct)) {
    if (!nearby.length || (direct !== "grass" && direct !== "dirt")) nearby.push(direct);
  }
  return nearby;
}
