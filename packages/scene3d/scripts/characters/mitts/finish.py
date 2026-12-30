"""Dye, grain, wear and saddle stitches. No photos, stamps or maker's marks."""

import numpy as np
from scipy.ndimage import gaussian_filter

from patterns import N


def pigment(hex_color):
    return np.array(list(bytes.fromhex(hex_color))) / 255.0


def paint(p, back=False, size=640):
    """RGB swatch sampled on the polar UV charts of the two skins."""
    y, x = np.mgrid[:size, :size].astype(np.float32) / (size - 1)
    x, y = (x - 0.5) / 0.48, (y - 0.5) / 0.48
    r = np.hypot(x, y)
    t = np.arctan2(x, y)
    s = (t * (N / (2 * np.pi))) % N
    rng = np.random.default_rng((721 if back else 513) + sum(map(ord, p.style)))

    def noise(sigma):
        field = gaussian_filter(rng.standard_normal(r.shape, dtype=np.float32), sigma * size / 640)
        return field / field.std()

    def line(d, width):
        return np.exp(-((d / width) ** 2))

    def shade(weight):
        hide[:] *= np.maximum(0.08, weight)[:, :, None]

    def ink(color, amount):
        hide[:] += np.clip(amount, 0, 1)[:, :, None] * (color - hide)

    def stitch(d, run, width=0.0038, length=1):
        dash = np.cos(run * (2 * np.pi / length))
        shade(1 - 0.48 * line(d, width * 2.3))
        ink(thread, line(d + width * 0.22 * dash, width) * np.clip(2 + 3.6 * dash, 0, 1))

    base = pigment(p.hide)
    thread = np.array([0.94, 0.74, 0.48]) * (0.74 if p.long else 0.90)
    cord = pigment(p.cord)
    hide = np.broadcast_to(base, (*x.shape, 3)).copy()
    web = (s <= 8) & (r > 0.48)
    # Raised leather ridges, rounded welts and double saddle stitching.
    cloud, pores, scuff = noise(17), noise(0.57), noise(3)
    lip = (0.60 if p.catcher else 0.78) - 0.05 * np.sin(3 * t + 0.8)
    lip -= (0.16 if p.catcher else 0.24) * np.exp(-(((s - 30) / 5) ** 2))
    lip += 0.012 * cloud
    if back:
        lip = 0.84 + 0.035 * np.sin(t * 4 + 1)
        for j in (10, 13, 16, 19, 24, 37, 41):
            d = (s - j - 0.9 * np.sin(3 * r + j * 0.4)) * r / 7
            support = (s > 8) & (r > 0.28) & (r < 0.89)
            shade(1 + support * (0.26 * line(d + 0.025, 0.02) - 0.49 * line(d, 0.011)))
            stitch(np.where(support, d - 0.016, 1), r * 28)
        strap = (s >= 25) & (s <= 35) & (r > 0.74)
        shade(1 - 0.23 * strap)
        for q in (0.78, 0.94):
            stitch(np.where(strap, r - q, 1), s * 3)
    else:
        # Polished, darkened ball seat and rippling creases radiating up from the heel.
        stain = line(r + 0.025 * cloud + 0.016 * scuff, 0.39 if p.catcher else 0.46)
        shade(1 - 0.48 * stain + 0.09 * line(r - 0.32, 0.13))
        for bend, slope in ((-0.33, 0.2), (0.34, -0.05), (0.10, 0.32), (-0.55, 0.25)):
            d = x - bend + slope * y + 0.24 * y * y + 0.014 * cloud + 0.003 * scuff
            shade(1 + line(y + 0.39, 0.31) * (0.19 * line(d - 0.019, 0.014) - 0.34 * line(d, 0.009)))
    welt = np.where(~web, r - lip, 1)
    shade(1 + 0.15 * line(welt - 0.13, 0.09) - 0.48 * line(welt, 0.017) + 0.2 * line(welt - 0.025, 0.014))
    stitch(welt - 0.046, s * 2.65, 0.0046)
    stitch(welt + 0.023, s * 2.38)
    # Alternating rawhide returns on the inside of the rolls.
    step = np.mod(s + 0.16, 1.0)
    strand = r - lip - 0.08 - 0.036 * step
    ink(cord * 0.34, line(strand, 0.017) * (step < 0.8) * (~web))
    ink(cord, line(strand + 0.003, 0.009) * (step < 0.76) * (~web))
    shade(1 - 0.27 * web)
    for j in [0.32, 3.4, 4.6, 7.72] if p.catcher else [0.46, 6.5, 7.47]:
        d = (s - j) * r / 7
        stitch(np.where(web, d, 1), r * 24)
    if p.catcher:
        for direction in (-1, 1):
            d = (r - 0.54) % 0.095 - 0.047 + direction * (s - 4) * 0.036
            inside = web & (abs(s - 4) < 1.0) & (r > 0.55)
            ink(cord * 0.28, line(d, 0.019) * inside)
            ink(cord, line(d, 0.012) * inside)
    for rad in [0.55, 0.90] if p.catcher else [0.57, 0.70, 0.73, 0.85, 0.922]:
        stitch(np.where(web, r - rad, 1), s * 3.0)
    shade(1 - 0.35 * line(r - 0.94, 0.014) + 0.30 * line(r - 0.989, 0.009))
    stitch(r - 0.929, s * 3.8)
    # Scuffed dye exposes the tan beneath, especially on the rolled edge.
    worn = 0.23 * line(r - 0.978, 0.034) + 0.12 * line(welt - 0.016, 0.022) + 0.075 * (cloud + 0.5 * scuff)
    ink(np.array([0.95, 0.60, 0.32]), np.maximum(worn, 0))
    shade(1 + 0.072 * cloud + 0.044 * scuff + 0.041 * pores)
    return (np.clip(hide, 0, 1) * 255 + 0.5).astype(np.uint8)
