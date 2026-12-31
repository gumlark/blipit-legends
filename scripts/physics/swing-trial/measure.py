"""What a learned swing did, to hold against measured hitters, and whether the forces add up.

python measure.py <swing.json>
"""

import json
import sys
from pathlib import Path

import mujoco
import numpy as np
import swing as S
from body import RANGE


def turned(R):
    """Which way a part faces seen from above, degrees."""
    return np.degrees(np.unwrap(np.arctan2(R[:, 0, 2], R[:, 2, 2])))


def measure(o):
    _, s = S.prepare(
        o, squeeze=o.get("squeeze") or 0, release=o.get("release"), dense=True
    )
    h = s.h
    m = s.m
    got = {
        k: [] for k in ("pelvis", "chest", "at", "turn", "power", "foot", "ground", "q")
    }
    mass, inertia = m.body_mass, m.body_inertia

    def watch(i, d, _):
        got["pelvis"].append(d.xmat[m.body("pelvis").id].reshape(3, 3).copy())
        got["chest"].append(d.xmat[m.body("chest").id].reshape(3, 3).copy())
        got["at"].append(d.xipos.copy())
        got["turn"].append(d.ximat.reshape(-1, 3, 3).copy())
        # Power of everything but weight and the ground: muscles, tendons, joints' own friction and ends.
        ends = np.zeros(m.nv)
        J = d.efc_J.reshape(-1, m.nv)
        rows = np.isin(d.efc_type[: d.nefc], [3])
        ends = J[: d.nefc][rows].T @ d.efc_force[: d.nefc][rows]
        got["power"].append(
            [
                d.qfrc_actuator @ d.qvel,
                d.qfrc_passive @ d.qvel,
                ends @ d.qvel,
                (d.qfrc_constraint - ends) @ d.qvel,
            ]
        )
        ground, foot = np.zeros(3), 0.0
        f = np.zeros(6)
        for c in range(d.ncon):
            con = d.contact[c]
            sides = [m.geom_bodyid[con.geom1], m.geom_bodyid[con.geom2]]
            if 0 in sides:
                mujoco.mj_contactForce(m, d, c, f)
                push = con.frame.reshape(3, 3).T @ f[:3] * (1 if sides[0] == 0 else -1)
                ground += push
                if m.body(max(sides)).name in ("foot_l", "toes_l"):
                    foot += push[1]
        got["ground"].append(ground)
        got["foot"].append(foot)
        got["q"].append(d.qpos[s.q].copy())

    _, seen = s.run(np.array(o["plan"]), watch=watch)
    g = {k: np.array(v) for k, v in got.items()}
    t, dt, n = s.ticks, S.TICK, len(s.names)
    # watch sees the start of each tick. The values in seen are from the end.
    hit = round(-S.START / S.TICK)
    rate = lambda x: np.gradient(x, dt)
    before = slice(5, hit)
    out = {"mph": float(np.linalg.norm(seen[hit - 1, 10 + n : 13 + n]) * 2.23694)}
    for part in ("pelvis", "chest"):
        r = np.abs(rate(turned(g[part])))
        k = int(np.argmax(r[before])) + 5
        out[part] = (round(float(r[k])), round(float(t[k]), 3))
    e = np.abs(rate(np.degrees(g["q"][:, s.names.index("elbow_l")])))
    out["lead elbow"] = (
        round(float(e[before].max())),
        round(float(t[5 + int(np.argmax(e[before]))]), 3),
    )
    weight = m.body_subtreemass[1] * 9.81
    # Force plates are read through a filter of about 20 ms.
    smooth = np.convolve(g["foot"], np.ones(10) / 10, "same") / weight
    out["front foot"] = (
        round(float(smooth[before].max()), 2),
        round(float(t[5 + int(np.argmax(smooth[before]))]), 3),
    )

    # Adding up, worked out from where the parts are and nothing else.
    v = np.gradient(g["at"], dt, axis=0)
    R = g["turn"]
    W = np.einsum("tbji,tbjk->tbik", R, np.gradient(R, dt, axis=0))
    w = np.stack([W[..., 2, 1], W[..., 0, 2], W[..., 1, 0]], -1)
    energy = 0.5 * (mass[None, :, None] * v**2).sum((1, 2)) + 0.5 * (
        inertia[None] * w**2
    ).sum((1, 2))
    height = 9.81 * (mass[None] * g["at"][..., 1]).sum(1)
    a, b = 5, hit
    work = g["power"][a:b].sum(0) * dt
    out["energy J"] = {
        "muscles": round(float(work[0])), "joints rub": round(float(work[1])), "joints' ends": round(float(work[2])),
        "feet and hands give": round(float(work[3])),
        "gained": round(float((energy + height)[b] - (energy + height)[a])), "bat": round(float(0.5 * mass[s.batb] * (v[b, s.batb] ** 2).sum() + 0.5 * (inertia[s.batb] * w[b, s.batb] ** 2).sum())),
    }  # fmt: skip
    push = (g["ground"][a:b] - [0, m.body_mass.sum() * 9.81, 0]).sum(0) * dt
    mom = (mass[None, :, None] * v).sum(1)
    out["push N s"] = {
        "ground and weight": push.round(1).tolist(),
        "body and bat": (mom[b] - mom[a]).round(1).tolist(),
    }
    q = np.degrees(g["q"])
    over = {}
    for i, (name, kind) in enumerate(h.muscles):
        lo, hi = RANGE[kind]
        far = max(lo - q[:, i].min(), q[:, i].max() - hi)
        if far > 1:
            over[name] = round(float(far), 1)
    out["past a joint's range"] = over
    return out


if __name__ == "__main__":
    for name in sys.argv[1:]:
        print(name)
        for k, v in measure(json.loads(Path(name).read_text())).items():
            print("  ", k, v)
