"""Visual comparison test. Run python review_mitts.py here with mitsuba==3.10.0.

The existing field glove in the left column is the game's adapted CC BY 4.0
scan by lamont-media, https://sketchfab.com/3d-models/521804314ee74a3e976c84e235757ea0
https://creativecommons.org/licenses/by/4.0/ . Existing parts use the
shared kit mask with a constant tan dye. All columns use the study poses.
"""

import io
import sys

import mitsuba as mi
import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFont

from budget import EQUIPMENT
from build_mitts import AXES, HERE, MODELS
from patterns import BALL, RADIUS, STYLES
from poses import fold
from readback import local, read


def make(m, name, tex):
    f = m.faces
    normal = m.vertex_normals.copy()
    mat = {
        "type": "roughplastic",
        "alpha": 0.34,
        "diffuse_reflectance": {"type": "bitmap", "bitmap": mi.Bitmap(np.ascontiguousarray(tex))},
    }
    buf = mi.Mesh(
        name,
        np.ascontiguousarray(f, dtype=np.uint32),
        np.array(m.vertices, dtype=np.float32),
        normal.astype("f"),
        np.array(m.vertex_attributes.get("uv", np.zeros((len(m.vertices), 2))), dtype="f"),
    )
    buf.set_bsdf(mi.load_dict(mat))
    return buf


def draw(shapes, direction=(0, 0, 1), size=344, samples=88, up=(0, 1, 0)):
    T = mi.ScalarTransform4f
    aim = np.array([-0.022, 0.121, 0.048])
    origin = aim + np.array(direction, dtype=float)
    scene = {
        "type": "scene",
        "integrator": {"type": "path", "max_depth": 4},
        "sensor": {
            "type": "orthographic",
            "to_world": T.look_at(origin=origin, target=aim, up=up) @ T.scale(0.167),
            "film": {
                "type": "hdrfilm",
                "width": size,
                "height": size,
                "pixel_format": "rgba",
                "rfilter": {"type": "tent"},
            },
            "sampler": {"type": "independent", "sample_count": samples},
        },
        "sky": {"type": "constant", "radiance": {"type": "rgb", "value": [0.53, 0.57, 0.64]}},
        "key": {
            "type": "directional",
            "direction": [0.6, -0.9, -0.5],
            "irradiance": {"type": "rgb", "value": [3.5, 3.1, 2.8]},
        },
        "fill": {
            "type": "directional",
            "direction": [-0.65, -0.50, 0.7],
            "irradiance": {"type": "rgb", "value": [1.9, 1.65, 1.55]},
        },
        **shapes,
    }
    # Mitsuba 3.10's constant emitter rejects per-light visibility.
    scene["integrator"]["hide_emitters"] = True
    a = np.array(mi.render(mi.load_dict(scene), spp=samples))
    rgb = np.clip(a[:, :, :3] + (1 - a[:, :, 3:4]) * np.array([0.76, 0.736, 0.69]), 0, 1)
    return Image.fromarray((rgb**0.4545 * 255 + 0.5).astype("uint8"))


BASE = {0: "mitt", 1: "glove", 2: "glove"}
NAMES = ["Catcher’s mitt", "First baseman’s mitt", "Fielder’s glove"]
FILE = ["catcher", "first-base", "fielder"]


def drawpart(category, p, amount):
    old = p is None
    name = BASE[category] if old else p.role
    a, f, targets, swatch = read(EQUIPMENT / "equipment-near.glb" if old else MODELS / (p.style + ".glb"), name)
    xy = a["POSITION"]
    v = local(xy)
    if old:
        if amount:
            v = fold(v, amount)
        r, g, _ = (
            np.asarray(Image.open(EQUIPMENT / "kit-mask.webp").convert("RGB"), dtype="f")[::-1].transpose(2, 0, 1)
            / 255
        )
        tex = (
            (np.array([170, 98, 55]) * (1 - g[..., None]) + np.array([234, 166, 102]) * g[..., None])
            * np.sqrt(r[..., None])
        ).astype("uint8")
    else:
        if amount:
            v = local(xy + targets["studyHalf" if amount == 0.5 else "studyShut"])
        tex = np.asarray(Image.open(io.BytesIO(swatch)).convert("RGB"))
    m = trimesh.Trimesh(v, f, process=False)
    m.vertex_attributes["uv"] = a["TEXCOORD_0"] / 65535.0
    if amount:
        _, ids, inv = np.unique(xy, axis=0, return_index=True, return_inverse=True)
        q = trimesh.Trimesh(v[ids], inv[f], process=False)
        m.vertex_normals = q.vertex_normals[inv]
    else:
        m.vertex_normals = a["NORMAL"] / 32767.0 @ AXES.T
    return {"glove": make(m, name, tex)}


def ball():
    a, b = np.mgrid[:256, :512] / 256
    # The seams follow a curved double arc. Tiny red stitches give a scale cue.
    d = a - 0.5 - 0.236 * np.sin(2 * np.pi * b)
    stitch = (np.abs(d) < 0.029) & (np.abs((b * 48 - abs(d) * 12) % 1 - 0.5) < 0.14)
    col = np.ones((256, 512, 3)) * [241, 234, 213]
    col *= 1 - 0.28 * np.exp(-((d / 0.006) ** 2))[..., None]
    col[stitch] = [156, 28, 19]
    return {
        "ball": {
            "type": "sphere",
            "center": BALL / 1000,
            "radius": RADIUS / 1000,
            "bsdf": {
                "type": "diffuse",
                "reflectance": {"type": "bitmap", "bitmap": mi.Bitmap(np.ascontiguousarray(col.astype("uint8")))},
            },
        }
    }


def sheet(i, N=336, spp=48):

    labels = ["Pocket", "Back", "Thumb edge", "Finger edge", "Tips", "Wrist", "Open", "Half", "Shut"]
    angles = [
        (0, 0, 1),
        (0, 0, -1),
        (-1, 0, 0),
        (1, 0, 0),
        (0, 1, 0),
        (0, -1, 0),
        (0.14, 0.23, 1),
        (0.14, 0.23, 1),
        (0.14, 0.23, 1),
    ]
    pad = 124
    top = 164
    W = 3 * N + pad
    H = top + 9 * N + 94
    page = Image.new("RGB", (W, H), "#faf8f3")
    drawtext = ImageDraw.Draw(page)
    fonts = "C:/Windows/Fonts/" if sys.platform == "win32" else None

    def txt(x, y, s, sz=24, c="#173e3a", bold=False, center=False):
        f = ImageFont.truetype(
            fonts + ("segoeuib.ttf" if bold else "segoeui.ttf")
            if fonts
            else ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
            sz,
        )
        drawtext.text((x, y), s, font=f, fill=c, anchor="mm" if center else "lm")

    drawtext.rectangle((0, 0, W, 96), fill="#123b35")
    txt(26, 43, NAMES[i], 42, "#fffaf1", True)
    txt(W - 333, 43, "LEFT HAND   /   " + str(i + 1).zfill(2) + "   OF   03", 22, "#f4ca8f", True)
    for j, label in enumerate(labels):
        txt(14, top + N * (j + 0.5), label, 18, bold=True)
    for col, p in enumerate([None, *STYLES[2 * i : 2 * i + 2]]):
        x0 = pad + col * N
        txt(
            x0 + N * 0.5,
            126,
            "Existing " + BASE[i] if p is None else p.style.replace("-", " ").title(),
            25,
            bold=True,
            center=True,
        )
        scene = drawpart(i, p, 0)
        for j, v in enumerate(angles):
            up = (0, 0, 1) if j in (4, 5) else (0, 1, 0)
            if j >= 6:
                scene = {**drawpart(i, p, (j - 6) * 0.5), **ball()}
            picture = draw(scene, v, N, spp, up)
            page.paste(picture, (x0, top + j * N))
    for j in range(1, 9):
        y = top + N * j
        drawtext.line((0, y, W, y), fill="#b8af9e" if j != 6 else "#17433a", width=2 if j != 6 else 5)
    for x in [pad + N, pad + 2 * N]:
        drawtext.line((x, top, x, H - 94), fill="#faf8f3", width=3)
    txt(
        20,
        H - 65,
        "Same scale and pocket center across all three columns. The first six views use the open geometry.",
        19,
        bold=True,
    )
    txt(20, H - 32, "Three study poses with a 73.6 mm ball. Game poses are pending.", 18)
    if i:
        txt(W - 474, H - 32, "Existing glove adapted from lamont-media · CC BY 4.0", 16)
    out = HERE / "tests"
    out.mkdir(exist_ok=True)
    page.save(out / (FILE[i] + ".jpg"), quality=83, subsampling=2, optimize=True)
    print(FILE[i], flush=True)


if __name__ == "__main__":
    mi.set_variant("scalar_rgb")
    for category in range(3):
        sheet(category)
