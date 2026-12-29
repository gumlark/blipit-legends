import { Matrix4, Vector3 } from "three";

// The ordinary TV code decides when to reveal a verdict and when to suppress the trail.
// Expand in screen space so a line keeps its width as the camera moves.
export function zonePacket(tv) {
  const max = 4 + 39 + 32,
    coords = new Float32Array(max * 4 * 34);
  const indices = Uint32Array.from(
    { length: max * 6 },
    (_, i) => Math.floor(i / 6) * 4 + [0, 1, 2, 2, 1, 3][i % 6],
  );
  let uploaded = false;
  return ({ pitch, opacity, head, verdict }, camera, { width, height }, items, commands) => {
    let count = 0;
    const screen = (point) => {
      const p = new Vector3(...point).project(camera);
      return [(p.x * width) / 2, (p.y * height) / 2, p.z];
    };
    function line([ax, ay, az], [bx, by, bz], half, color) {
      if (az > 1 || bz > 1 || az < -1 || bz < -1) return;
      const dx = bx - ax,
        dy = by - ay;
      const length = Math.hypot(dx, dy);
      if (!length) return;
      const x = (-dy / length) * half,
        y = (dx / length) * half;
      for (const [a, b] of [
        [ax - x, ay - y],
        [ax + x, ay + y],
        [bx - x, by - y],
        [bx + x, by + y],
      ]) {
        coords.set(
          [(a * 2) / width, (b * 2) / height, 0, 0, 0, 1, 0, 0, ...color, opacity],
          count * 34,
        );
        count++;
      }
    }
    const { left, right, bottom, top, z } = pitch.zone;
    const box = [
      [left, bottom, z],
      [left, top, z],
      [right, top, z],
      [right, bottom, z],
    ].map(screen);
    const half = Math.max(0.75, height * 0.0017);
    for (let i = 0; i < 4; i++) line(box[i], box[(i + 1) % 4], half, [1, 1, 1]);
    if (head !== null) {
      let last = screen(pitch.at(pitch.release));
      for (let i = 1; i <= 39; i++) {
        const next = screen(pitch.at(pitch.release + ((head - pitch.release) * i) / 39));
        line(last, next, half * (0.45 + i / 39), [1, 0.76, 0.12]);
        last = next;
      }
    }
    if (verdict) {
      const [cx, cy] = pitch.at(pitch.cross);
      const point = (i) =>
        screen([
          cx + 0.0368 * Math.cos((i * Math.PI) / 16),
          cy + 0.0368 * Math.sin((i * Math.PI) / 16),
          z,
        ]);
      for (let i = 0; i < 32; i++)
        line(
          point(i),
          point(i + 1),
          half * 1.2,
          verdict === "strike" ? [0.96, 0.07, 0.04] : [0.05, 0.47, 1],
        );
    }
    if (!count) return;
    if (uploaded) tv.update(0, coords);
    else tv.mesh(0, coords, indices);
    uploaded = true;
    commands.push(0, 0, (count / 4) * 6, items.length / 32, 1, 0, 0);
    items.push(...new Matrix4().elements, 1, 1, 1, 1, 0, 7, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0);
  };
}
