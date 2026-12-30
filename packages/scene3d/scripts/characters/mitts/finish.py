"""Dye, grain, wear and saddle stitches. No photos, stamps or maker's marks."""

import numpy as np
from scipy.ndimage import gaussian_filter

from patterns import BALL, N, outline


def pigment(hex_color):
    return np.array(list(bytes.fromhex(hex_color))) / 255.0


def lace_offset(station, tilt):
    """One narrow diagonal return per station. Match both lips across the roll."""
    return (station + 0.185 * tilt) % 1 - 0.5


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
        if color is cord or color is thread:
            trim[:] = np.maximum(trim, amount * (1.0 if color is cord else 0.56))

    def stitch(d, run, width=0.0038, length=1):
        dash = np.cos(run * (2 * np.pi / length))
        shade(1 - 0.48 * line(d, width * 2.3))
        ink(thread, line(d + width * 0.22 * dash, width) * np.clip(2 + 3.6 * dash, 0, 1))

    base = pigment(p.hide)
    thread = np.array([0.94, 0.74, 0.48]) * (0.74 if p.long else 0.90)
    cord = pigment(p.cord)
    hide = np.broadcast_to(base, (*x.shape, 3)).copy()
    trim = np.zeros_like(x)
    web = (s <= 8) & (r > 0.48)
    # Raised leather ridges, rounded welts and double saddle stitching.
    cloud, pores, scuff = noise(17), noise(0.57), noise(3)
    lip = (0.60 if p.catcher else 0.78) - 0.05 * np.sin(3 * t + 0.8)
    lip -= (0.16 if p.catcher else 0.24) * np.exp(-(((s - 30) / 5) ** 2))
    lip += 0.012 * cloud
    if back:
        lip = 0.84 + 0.035 * np.sin(t * 4 + 1)
        # Long seams run from separate points above the cuff along the
        # finger stalls. The thumb panel wraps independently around the web.
        # Restore the actual panel coordinates in millimetres. Straight
        # strokes on the circular UV chart kink at the pocket's centre.
        edge = outline(p)

        def panel(axis):
            return BALL[axis] + r * (np.interp(s, np.arange(N), edge[:, axis], period=N) - BALL[axis])

        across, length = panel(0), panel(1)
        for start, end in ((-26, -39), (-5, -11), (16, 22), (35, 53)):
            t = np.clip((length - 40) / 180, 0, 1)
            path = start + (end - start) * t - 6 * np.sin(t * np.pi)
            d = (across - path) / 135
            active = (length > 38) & (r < lip - 0.01) & ~web
            shade(1 + active * (0.21 * line(d + 0.018, 0.017) - 0.57 * line(d, 0.014)))
            stitch(np.where(active, d - 0.018, 1), length / 5, 0.005)
        thumb = (across + 42 + 0.73 * (length - 40) - 0.0017 * (length - 70) ** 2) / 135
        active = (length > 42) & (r < lip) & ~web
        shade(1 - active * 0.60 * line(thumb, 0.015))
        stitch(np.where(active, thumb + 0.02, 1), length / 4, 0.005)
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
    # Stop at the inside of the piping. Extending the returns past
    # their holes paints stray bright bars between the rim ties.
    strand = r - np.minimum(lip + 0.08, 0.813) - 0.036 * step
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
    edge = line(r - 0.98, 0.04) + 0.47 * line(welt - 0.016, 0.024)
    wear = edge if back else edge + 0.49 * line(r - 0.27, 0.17)
    worn = wear * np.clip(0.25 + 0.12 * cloud + 0.13 * scuff, 0, 0.56)
    ink(np.array([0.95, 0.60, 0.32]), worn)
    shade(1 + 0.043 * cloud + 0.031 * scuff + 0.035 * pores)
    # Flat rawhide through dark punched holes. The corresponding return
    # wraps the rounded edge at the same angular station on both sides.
    around = lace_offset(s, (1.5 - np.clip((r - 0.884) / 0.116, 0, 1)) * (1 if back else -1))
    run = (s < 24.8) | (s > 35.2)
    hole = np.hypot(around * 0.135, r - 0.884)
    ink(base * 0.10, run * line(hole, 0.026))
    strap = run & (r > 0.884)
    ink(base * 0.26, strap * line(around, 0.136))
    ink(cord, strap * np.clip((0.105 - abs(around)) * 38, 0, 1))
    shade(1 + 0.10 * line(around + 0.041, 0.02) * strap - 0.16 * line(around - 0.052, 0.022) * strap)
    if back:
        # The keeper runs across the hand. Follow its rolled edges, with
        # two rows of saddle stitches and short doubled ties at each end.
        across = (s - 30) * 0.13
        band = np.maximum(abs(across) - 0.54, np.abs(r - 0.856) - 0.107)
        keeper = band <= 0
        trim[keeper] = 0.075
        ink(base * (1.11 + 0.03 * scuff + 0.02 * pores)[:, :, None], keeper)
        shade(1 - 0.72 * line(band, 0.014) - 0.32 * line(band - 0.028, 0.019))
        stitch(np.where(keeper, band + 0.027, 1), np.where(abs(across) > 0.5, r, across) * 27, 0.0075)
        for side in (-1, 1):
            for j in (0.378, 0.441):
                center = side * j + 0.23 * (r - 0.85)
                ends = np.hypot(across - center, abs(r - 0.85) - 0.048)
                ink(base * 0.09, line(ends, 0.033))
                ink(cord, line(across - center, 0.018) * (abs(r - 0.85) < 0.05))

    # Kit dye is chosen at run time. Convert the dyed swatch to the renderer's
    # shade, trim and roughness channels, keeping lighter thread distinct.
    light = hide @ np.array([0.30, 0.58, 0.12])
    dye = base @ [0.30, 0.58, 0.12]
    trim = np.maximum(trim, 0.32 * worn)
    shade = np.clip(0.69 * (light / dye) ** 1.7, 0.065, 1)
    return np.stack([shade, trim, 0.64 + 0.045 * pores - 0.17 * line(r, 0.42)], axis=2)
