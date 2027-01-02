"""Real fingers round the handle: nothing else joins hands and bat."""

import mujoco
import numpy as np
from body import DIGITS, SHARE

SIDES = ("_l", "_r")
# The thumb presses with about this share of what one hand gives.
THUMB = 0.3


class Grip:
    def __init__(self, swing):
        self.s, m = swing, swing.m
        self.m = m
        self.pull = {
            s: [m.actuator(f"{d}{s}").id for d in [*DIGITS, "thumb"]] for s in SIDES
        }
        self.share = np.array([SHARE[d] for d in DIGITS] + [THUMB])
        self.fq, self.fv = [], []
        for s in SIDES:
            for d in [*DIGITS, "thumb"]:
                for n in range(3):
                    j = m.joint(f"{d}{n}{s}").id
                    self.fq.append(m.jnt_qposadr[j])
                    self.fv.append(m.jnt_dofadr[j])
        self.wood = {m.geom("handle").id, m.geom("knob").id}
        self.side = {}
        for g in range(m.ngeom):
            n = m.geom(g).name
            if n.endswith(SIDES) and n[:-2].rstrip("012") in [*DIGITS, "thumb", "palm"]:
                self.side[g] = (n[-2:], n[:-2].rstrip("012"))
        # Newton metres at the knuckle for a newton of squeeze, found by `settle`.
        self.lever = 0.03
        self.hand = {s: m.body(f"hand{s}").id for s in SIDES}
        self.bat = m.body("bat").id

    def squeeze(self, d, newton):
        for s in SIDES:
            d.ctrl[self.pull[s]] = self.share * newton[s] * self.lever

    def forces(self, d):
        """Newtons between each hand and the wood: squeezed by the fingers, and carried along the bat."""
        out = {
            s: {"fingers": 0.0, "palm": 0.0, "along": 0.0, "squeeze": np.zeros(3)}
            for s in SIDES
        }
        f = np.zeros(6)
        up = d.xmat[self.bat].reshape(3, 3)[:, 1]
        for i in range(d.ncon):
            c = d.contact[i]
            a, b = c.geom1, c.geom2
            g = a if a in self.side else b if b in self.side else None
            if g is None or c.efc_address < 0:
                continue
            s, part = self.side[g]
            mujoco.mj_contactForce(self.m, d, i, f)
            fr = c.frame.reshape(3, 3)
            push = fr.T @ f[:3] * (1 if b in self.wood else -1)
            out[s]["palm" if part == "palm" else "fingers"] += f[0]
            out[s]["along"] += push @ up
            if part not in ("palm", "thumb"):
                out[s]["squeeze"] += push
        for s in SIDES:
            out[s]["squeeze"] = float(np.linalg.norm(out[s]["squeeze"]))
        return out

    def close(self, d, newton, seconds=0.25):
        """Closes the hands round the handle while the body stands still."""
        m = self.m
        hold = np.ones(m.nq, bool)
        hold[self.fq] = False
        still = np.ones(m.nv, bool)
        still[self.fv] = False
        q = d.qpos.copy()
        for s in SIDES:
            for k, dgt in enumerate([*DIGITS, "thumb"]):
                for n, a in enumerate((45, 55, 25) if dgt != "thumb" else (5, 10, 10)):
                    d.qpos[m.jnt_qposadr[m.joint(f"{dgt}{n}{s}").id]] = (
                        np.radians(a) * 0.35
                    )
        for k in range(round(seconds / m.opt.timestep)):
            r = min(1, k * m.opt.timestep / (seconds * 0.5))
            self.squeeze(d, {s: newton[s] * (0.05 + 0.95 * r) for s in SIDES})
            mujoco.mj_step(m, d)
            d.qpos[hold] = q[hold]
            d.qvel[still] = 0
        mujoco.mj_forward(m, d)
        return self.forces(d)

    def place(self, d, s):
        """How a hand sits on the bat: how far up the handle, and turned how far round it."""
        Rb = d.xmat[self.bat].reshape(3, 3)
        at = Rb.T @ (d.xpos[self.hand[s]] - d.xpos[self.bat])
        R = Rb.T @ d.xmat[self.hand[s]].reshape(3, 3)
        return at, R
