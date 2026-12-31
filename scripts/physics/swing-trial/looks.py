"""What a learned swing has to have to look like a hitter's, beside what hitters' bodies were measured to do.

    python looks.py <learned.json> ...

Welch 1995 (with Escamilla 2009): the front knee is bent about 70 degrees as the hands start and 11 to 20
at the ball, the feet are about 85 cm
apart at the ball (his stride length), and the hips turn about 714 degrees a second.
"""

import json
import sys
from pathlib import Path

import mujoco
import numpy as np
import swing as S
from export import play

# Name, least, most.
BOUNDS = {
    "front knee as the hands start, degrees": (35, 80),
    "front knee at the ball, degrees": (0, 35),
    "feet apart at the ball, cm": (70, 100),
    "head and neck move over the swing to the ball, cm": (0, 25),
    "rear toe off the ground, cm": (0, 6),
    "hips, degrees a second": (550, 900),
}


def looks(o):
    s, states = play(o, o.get("squeeze") or 0, o.get("release"))
    d = mujoco.MjData(s.m)
    t = s.ticks

    def at(i, name):
        d.qpos[:] = states[i]
        mujoco.mj_kinematics(s.m, d)
        return d.site(name).xpos.copy() / s.h.scale

    def knee(i):
        hip, k, ankle = (at(i, n + "_l") for n in ("hip", "knee", "ankle"))
        a, b = k - hip, ankle - k
        return float(
            np.degrees(
                np.arccos(np.clip(a @ b / np.linalg.norm(a) / np.linalg.norm(b), -1, 1))
            )
        )

    hands, ball = (int(np.searchsorted(t, x)) for x in (-0.15, 0.0))
    ground = at(0, "ball_r")[1]
    yaws = []
    for q in states[: ball + 1]:
        w, x, y, z = q[3:7]
        yaws.append(np.arctan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)))
    turn = np.degrees(np.gradient(np.unwrap(yaws), S.TICK))
    return {
        "front knee as the hands start, degrees": knee(hands),
        "front knee at the ball, degrees": knee(ball),
        "feet apart at the ball, cm": 100
        * float(np.linalg.norm((at(ball, "ankle_l") - at(ball, "ankle_r"))[[0, 2]])),
        "head and neck move over the swing to the ball, cm": 100
        * float(np.linalg.norm(at(ball, "neck") - at(hands, "neck"))),
        "rear toe off the ground, cm": 100
        * float(max(at(i, "ball_r")[1] for i in range(0, len(states), 10)) - ground),
        "hips, degrees a second": float(np.abs(turn[5:]).max()),
    }


if __name__ == "__main__":
    for path in sys.argv[1:]:
        print(path)
        for name, value in looks(json.loads(Path(path).read_text())).items():
            least, most = BOUNDS[name]
            print(
                f"  {name}: {value:.0f} {'ok' if least <= value <= most else f'NOT {least} to {most}'}"
            )
