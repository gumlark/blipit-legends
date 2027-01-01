"""Left hand, in metres. Evaluate the exact recorded joint turns used in rig.ts."""

import json
import sys
from functools import cache
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from scipy.spatial.transform import Rotation, Slerp

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / "src"
sys.path.insert(0, str(HERE.parent))

import leather

rest = json.loads((SOURCE / "motion/skeletonRest.json").read_text())
rig = json.loads(leather.RIG.read_text())
BONES = list(rest["bones"]) + [h["name"] for h in rig["helpers"]]
hand = rest["hands"]["hand_l"]
direction, palm = hand["direction"], hand["palm"]
AXES = np.array([np.cross(direction, palm), direction, palm])
WRIST = np.array(rest["bones"]["hand_l"]["position"])
SLOTS = [BONES.index(name + "_l") for name in ["hand", *leather.JOINTS]]
AT = leather.joints(SimpleNamespace(origin=WRIST, axes=AXES))


@cache
def recorded():
    # The initial character build can run before a joint track exists.
    return json.loads(leather.OUT.read_text())


def turns(kind, grip):
    # Quaternion interpolation in the actor's frame, then back to the left hand.
    qs = recorded()["turns"][kind]
    rot = [Slerp(recorded()["grips"], Rotation.from_quat(qs[k]))(grip).as_rotvec() for k in leather.JOINTS]
    return np.degrees(np.asarray(rot) @ AXES.T).reshape(5, 3, 3)


def pose(vertices, w, kind, grip):
    return leather.fold(vertices, w, AT, turns(kind, grip))


def unpack(a):
    w = np.zeros((len(a["POSITION"]), len(BONES)))
    np.add.at(w, (np.arange(len(w))[:, None], a["JOINTS_0"]), a["WEIGHTS_0"] / 255.0)
    subset = w[:, SLOTS]
    subset[:, 0] += 1 - subset.sum(1)
    return subset


def mounts(p, v):
    # Each strip of the hide blends the adjoining two finger rays. Along a
    # ray, hand, knuckle, middle and tip take turns. At most four influences.
    x, y, _ = v.T * 1000
    row = x + 0.21 * y
    width = [-74, -1, 36, 76, 119]
    ray = np.interp(row, width, range(5))
    s = np.clip((y - 32) * 3 / (155 if p.catcher else 183), 0, 3)
    s = np.maximum(s, np.clip((-row - 20) / 28, 0, 3) * np.clip((y - 17) / 68, 0, 1))
    # The little finger carries its heel round too. Distribute the bend
    # along the pad rather than leaving a rigid corner on the wrist.
    s += 0.24 * leather.step(row, 18, 64) * leather.step(y, 0, 32) * leather.step(y, 122, 45)
    # The heel of the web follows the knuckle more than the fingertip.
    if p.catcher:
        s -= 0.85 * leather.step(y, 135, 215) * leather.step(row, 78, -5)
    else:
        s -= 0.58 * leather.step(y, 155, 260)
        s -= 0.88 * leather.step(y, 140, 220) * leather.step(row, 80, -5)
    w = np.zeros((len(v), 16))
    for i in range(5):
        d = np.maximum(0, 1 - abs(i - ray))
        for j in range(3):
            w[:, 1 + i * 3 + j] = d * np.maximum(0, 1 - abs(j + 1 - s))
    w[:, 0] = np.maximum(0, 1 - w.sum(1))
    return w


def broken_in(p, v, w):
    # Roll the two wings up around the ball, leaving room at the heel
    # for the wrist and under the index for the ball as the hand curls.
    v = v.copy()
    x, y, z = v.T * 1000
    row = x + 0.21 * y
    heel = leather.step(y, 83, 44) * leather.step(z, 0, 30)
    heel *= 0.6 * leather.step(y, -19, 28)
    wing = leather.step(row, 26 if p.catcher else 72, 85 if p.catcher else 108)
    wing *= leather.step(y, 176, 100) * leather.step(y, 26, 80)
    v[:, 2] += (0.020 if p.catcher else 0.033) * (heel + wing)
    v[:, 2] -= 0.0018 * leather.step(row, 8, 49) * leather.step(y, 105, 183)
    v[:, 2] -= 0.007 * leather.step(row, -60, -105) * leather.step(y, 20, 110)
    if not p.catcher:
        v[:, 2] -= 0.009 * np.exp(-(((x - 22) / 33) ** 2) - ((y - 126) / 35) ** 2)
    curl = leather.turns(
        (28, 10, 4), [(5, 8, 8), (6, 9, 9), (6, 9, 9), (4, 8, 8)], [(2, 2, 2), (8, 4, 3), (16, 6, 4), (26, 9, 5)]
    )
    shaped = leather.fold(v, w, AT, curl * (0.72 if p.catcher else 0.42))
    # Roll the lower outside into the cuff instead of leaving a stiff
    # flare where the pinky meets the fixed wrist.
    tuck = leather.step(x, 17, 90) * leather.step(y, 115, 44) * leather.step(y, -20, 17)
    shaped[:, 0] -= (0.014 if p.catcher else 0.011) * tuck
    shaped[:, 2] -= 0.007 * tuck
    # Round off the very tip of the roll where there is no more
    # finger underneath, keeping the change outside the wrist port.
    if not p.catcher:
        rim = leather.step(x, 47, 84) * leather.step(y, 100, 40)
        shaped[:, 0] -= 0.009 * rim
        shaped[:, 1] -= 0.004 * rim
    return shaped
