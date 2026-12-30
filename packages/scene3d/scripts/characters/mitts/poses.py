"""Left hand, in metres. Evaluate the exact recorded joint turns used in rig.ts."""

import json
import sys
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation, Slerp

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / "src"
sys.path.insert(0, str(HERE.parent))
from types import SimpleNamespace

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
POSES = json.loads(leather.OUT.read_text())
LOOSE = POSES["grips"][1]


def turns(kind, grip):
    # Quaternion interpolation in the actor's frame, then back to the left hand.
    qs = POSES["turns"][kind]
    rot = [Slerp(POSES["grips"], Rotation.from_quat(qs[k]))(grip).as_rotvec() for k in leather.JOINTS]
    return np.degrees(np.asarray(rot) @ AXES.T).reshape(5, 3, 3)


def pose(vertices, w, kind, grip):
    return leather.fold(vertices, w, AT, turns(kind, grip))


def unpack(a):
    w = np.zeros((len(a["POSITION"]), len(BONES)))
    np.add.at(w, (np.arange(len(w))[:, None], a["JOINTS_0"]), a["WEIGHTS_0"] / 255.0)
    subset = w[:, SLOTS]
    subset[:, 0] += 1 - subset.sum(1)
    return subset


def kind(p):
    return "field" if p.field else p.role


def mounts(p, v):
    # Each strip of the hide blends the adjoining two finger rays. Along a
    # ray, hand, knuckle, middle and tip take turns. At most four influences.
    x, y, z = v.T * 1000
    row = x + 0.21 * y
    width = [-74, -1, 36, 76, 119]
    ray = np.interp(row, width, range(5))
    s = np.clip((y - 32) * 3 / (155 if p.catcher else 183), 0, 3)
    s = np.maximum(s, np.clip((-row - 20) / 28, 0, 3) * np.clip((y - 17) / 68, 0, 1))
    w = np.zeros((len(v), 16))
    for i in range(5):
        d = np.maximum(0, 1 - abs(i - ray))
        for j in range(3):
            w[:, 1 + i * 3 + j] = d * np.maximum(0, 1 - abs(j + 1 - s))
    w[:, 0] = np.maximum(0, 1 - w.sum(1))
    return w


def broken_in(p, v, w):
    curl = leather.turns(
        (28, 10, 4), [(5, 8, 8), (6, 9, 9), (6, 9, 9), (4, 8, 8)], [(2, 2, 2), (8, 4, 3), (16, 6, 4), (26, 9, 5)]
    )
    return leather.fold(v, w, AT, curl * (0.72 if p.catcher else 0.85 if p.field else 0.42))
