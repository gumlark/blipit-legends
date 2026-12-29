// The Rust window is mutably borrowed through its requestAnimationFrame yield.
// Never build another packet during that borrow, or accumulate stale camera poses.
export function latestOnly(render, recover) {
  let pending,
    busy = false,
    closed = false;
  async function flush() {
    busy = true;
    try {
      while (!closed && pending) {
        const current = pending;
        pending = null;
        await render(current);
      }
    } catch (error) {
      if (!closed) {
        closed = true;
        recover(error);
      }
    } finally {
      busy = false;
    }
  }
  return {
    offer(frame) {
      if (closed) return;
      pending = frame;
      if (!busy) void flush();
    },
    close() {
      closed = true;
      pending = null;
    },
  };
}
