"""Incremental mitt build. Supply a pristine #772 characters directory.

Preserve all other meshes and their UVs, including the simulated clothes.
Only the two released swatch areas in the shared kit sheets are reused.
"""

import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from glb import Writer
from lod import LEVELS, budget, ordered, simplify
from mitt import mitts
from PIL import Image
from rig import top_four

from budget import sizes
from poses import AXES, BONES, WRIST
from readback import read


def rebuild(original, out):
    if original.resolve() == out.resolve():
        raise ValueError("Use a separate, unmodified source for the kit sheets.")
    actors = mitts(SimpleNamespace(axes=AXES, origin=WRIST), BONES, 0)
    parts = {p.name: p for p in actors}
    # The left and right slots occupy only old mitt UVs and unused space.
    size = 2048
    mask = np.array(Image.open(original / "kit-mask.webp").convert("RGB"))[::-1] / 255
    normal = np.array(Image.open(original / "kit-normal.webp").convert("RGB"))[::-1] / 255
    used = np.zeros((size, size), bool)
    for part, (x, y) in zip(actors, [(410, 450), (1130, 432)], strict=True):
        part.uv = (part.scan.layout * (275 / 0.285) + [x + 0.5, y + 0.5]) / size
        part.scan.paint(part.uv, mask, used)
    normal[used] = [0.5, 0.5, 1]
    for level in LEVELS:
        path = original / f"equipment-{level}.glb"
        writer = Writer("GPL-3.0; glove and shoe CC BY 4.0, see docs/broadcast/assets.md")
        for name, _, _ in sizes(path):
            if name in parts:
                part = parts[name]
                faces = simplify(part, budget(part, level), part.w, BONES)
                keep, f = ordered(faces, len(part.v))
                writer.mesh(
                    name,
                    f,
                    part.v[keep],
                    part.n[keep],
                    part.uv[keep],
                    *top_four(part.w[keep]),
                    part.z[keep],
                    part.m[keep],
                    [],
                )
                print(level, name, len(f))
                continue
            a, f, m, _ = read(path, name)
            uv = a["TEXCOORD_0"] / 65535.0
            if name not in ("jersey", "pants", "pants_high"):
                # A generous gutter must separate every retained triangle
                # from both rectangles, even in the coarsest mesh.
                corners = uv[f] * size
                for x, y in ((410, 450), (1130, 432)):
                    clash = (corners.max(1) > [x - 7, y - 7]).all(1) & (corners.min(1) < [x + 558, y + 318]).all(1)
                    if clash.any():
                        raise ValueError(f"Atlas slot overlaps {level} {name}")
            morphs = np.stack(list(m.values()), 1) * 2.0 / 32767 if m else np.zeros((len(uv), 0, 3))
            writer.mesh(
                name,
                f,
                a["POSITION"] * 2.0 / 32767,
                a["NORMAL"] / 32767.0,
                uv,
                a["JOINTS_0"],
                a["WEIGHTS_0"] / 255.0,
                a["_ZONE"].ravel(),
                morphs,
                list(m),
            )
        writer.save(out / path.name)
    for label, pixels, quality in (("kit-mask", mask, 88), ("kit-normal", normal, 90)):
        Image.fromarray(np.rint(255 * pixels[::-1]).astype("uint8")).save(
            out / (label + ".webp"), quality=quality, method=6
        )


if __name__ == "__main__":
    from budget import EQUIPMENT

    rebuild(Path(sys.argv[1]), EQUIPMENT)
