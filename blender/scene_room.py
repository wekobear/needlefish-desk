"""The room: floor, walls, the window with its blinds and the night view behind it.

The window sits in the left wall (x = -0.85). Venetian blinds hang just inside it; every
slat is its own strip of quads so the viewer can turn each one about its long axis.
"""
import math

import bmesh
from mathutils import Vector

from dlib import C, Part, T, box, catmull, collection, cylinder, glow, make, quad, tube, uv_rect

WIN_Y0, WIN_Y1, WIN_Z0, WIN_Z1 = -1.152, -0.388, 0.855, 1.95     # the opening
WALL_X, BACK_Y, RIGHT_X, FRONT_Y, CEIL_Z = -0.85, 0.45, 1.61, -2.0, 2.6
# measured on the reference: fifty slats 25 mm wide on a 21.5 mm pitch, so they overlap a little
SLAT_N, SLAT_W, SLAT_X, SLAT_Z0, SLAT_Z1 = 50, 0.0253, -0.8235, 0.877, 1.929
TILT_OPEN, TILT_CLOSED = 22.0, 80.0


def build():
    coll = collection("Room")
    wall, left = C(0xD8CEC0), WALL_X
    # the left wall in four pieces around the opening
    left_quads = [
        ((FRONT_Y, 0.0), (BACK_Y, 0.0), (BACK_Y, WIN_Z0), (FRONT_Y, WIN_Z0)),
        ((FRONT_Y, WIN_Z1), (BACK_Y, WIN_Z1), (BACK_Y, CEIL_Z), (FRONT_Y, CEIL_Z)),
        ((FRONT_Y, WIN_Z0), (WIN_Y0, WIN_Z0), (WIN_Y0, WIN_Z1), (FRONT_Y, WIN_Z1)),
        ((WIN_Y1, WIN_Z0), (BACK_Y, WIN_Z0), (BACK_Y, WIN_Z1), (WIN_Y1, WIN_Z1)),
    ]
    parts = [
        Part(quad((left, FRONT_Y, 0), (RIGHT_X, FRONT_Y, 0), (RIGHT_X, BACK_Y, 0), (left, BACK_Y, 0), (0, 0, 1)),
             "matte", C(0x4C4441), prio=lambda f: 1.0),
        Part(quad((left, BACK_Y, 0), (RIGHT_X, BACK_Y, 0), (RIGHT_X, BACK_Y, CEIL_Z), (left, BACK_Y, CEIL_Z), (0, -1, 0)), "matte", wall),
        Part(quad((RIGHT_X, FRONT_Y, 0), (RIGHT_X, BACK_Y, 0), (RIGHT_X, BACK_Y, CEIL_Z), (RIGHT_X, FRONT_Y, CEIL_Z), (-1, 0, 0)), "matte", wall),
        Part(quad((left, FRONT_Y, CEIL_Z), (RIGHT_X, FRONT_Y, CEIL_Z), (RIGHT_X, BACK_Y, CEIL_Z), (left, BACK_Y, CEIL_Z), (0, 0, -1)), "matte", C(0xE4DED4)),
        # the wall behind the visitor is never in view: a cheap bounce surface
        Part(quad((left, FRONT_Y, 0), (RIGHT_X, FRONT_Y, 0), (RIGHT_X, FRONT_Y, CEIL_Z), (left, FRONT_Y, CEIL_Z), (0, 1, 0)), "matte", wall, prio=lambda f: 0.05),
    ]
    for (y0, z0), (y1, _), (y2, z1), (y3, _) in left_quads:
        parts.append(Part(quad((left, y0, z0), (left, y1, z0), (left, y2, z1), (left, y3, z1), (1, 0, 0)), "matte", wall))
    make("room_shell", parts, "room", coll=coll)

    white = C(0xF2EFE9)
    d = 0.10                                                     # wall thickness
    x_out = left - d
    reveal = [
        quad((x_out, WIN_Y0, WIN_Z0), (left, WIN_Y0, WIN_Z0), (left, WIN_Y0, WIN_Z1), (x_out, WIN_Y0, WIN_Z1), (0, 1, 0)),
        quad((x_out, WIN_Y1, WIN_Z0), (left, WIN_Y1, WIN_Z0), (left, WIN_Y1, WIN_Z1), (x_out, WIN_Y1, WIN_Z1), (0, -1, 0)),
        quad((x_out, WIN_Y0, WIN_Z1), (left, WIN_Y0, WIN_Z1), (left, WIN_Y1, WIN_Z1), (x_out, WIN_Y1, WIN_Z1), (0, 0, -1)),
        quad((x_out, WIN_Y0, WIN_Z0), (left, WIN_Y0, WIN_Z0), (left, WIN_Y1, WIN_Z0), (x_out, WIN_Y1, WIN_Z0), (0, 0, 1)),
    ]
    fw, fx0, fx1 = 0.045, x_out + 0.01, x_out + 0.055            # frame members
    frame = [Part(bm, "satin", white) for bm in reveal]
    frame.append(Part(box(fx0, fx1, WIN_Y0, WIN_Y1, WIN_Z0, WIN_Z0 + fw, 0.003), "satin", white))
    frame.append(Part(box(fx0, fx1, WIN_Y0, WIN_Y1, WIN_Z1 - fw, WIN_Z1, 0.003), "satin", white))
    frame.append(Part(box(fx0, fx1, WIN_Y0, WIN_Y0 + fw, WIN_Z0, WIN_Z1, 0.003), "satin", white))
    frame.append(Part(box(fx0, fx1, WIN_Y1 - fw, WIN_Y1, WIN_Z0, WIN_Z1, 0.003), "satin", white))
    mid = (WIN_Y0 + WIN_Y1) / 2
    frame.append(Part(box(fx0, fx1 + 0.004, mid - 0.026, mid + 0.026, WIN_Z0, WIN_Z1, 0.003), "satin", white))
    # inner sash bars in each casement (no glass: the night is 1.55 m away and lets the light in)
    for y0, y1 in ((WIN_Y0 + fw, mid - 0.026), (mid + 0.026, WIN_Y1 - fw)):
        s = 0.022
        frame.append(Part(box(fx1, fx1 + 0.012, y0, y1, WIN_Z0 + fw, WIN_Z0 + fw + s, 0.002), "satin", white))
        frame.append(Part(box(fx1, fx1 + 0.012, y0, y1, WIN_Z1 - fw - s, WIN_Z1 - fw, 0.002), "satin", white))
        frame.append(Part(box(fx1, fx1 + 0.012, y0, y0 + s, WIN_Z0 + fw, WIN_Z1 - fw, 0.002), "satin", white))
        frame.append(Part(box(fx1, fx1 + 0.012, y1 - s, y1, WIN_Z0 + fw, WIN_Z1 - fw, 0.002), "satin", white))
    # the sill
    frame.append(Part(box(x_out - 0.005, left + 0.06, WIN_Y0 - 0.04, WIN_Y1 + 0.04, WIN_Z0 - 0.022, WIN_Z0, 0.004), "satin", white))
    frame.append(Part(box(left - 0.002, left + 0.012, WIN_Y0 - 0.04, WIN_Y1 + 0.04, WIN_Z0 - 0.12, WIN_Z0 - 0.022, 0.003), "satin", white))
    make("room_window", frame, "decor", coll=coll)

    # the night view, 1.55 m behind the glass
    view = quad((-2.4, -1.85, 0.0), (-2.4, 1.35, 0.0), (-2.4, 1.35, 2.4), (-2.4, -1.85, 2.4), (1, 0, 0))
    uv_rect(view, (0, 0, 1, 1), project=lambda f, x, y, z: ((y + 1.85) / 3.2, z / 2.4))
    make("room_window_view", [Part(view, glow("EM_city", 0xFFFFFF, 1.0, "city_night.png"), uv="fixed", smooth=0)],
         None, coll=coll, props={"glow": "base"})

    # blinds: head rail, slats, wand and cords
    make("room_blinds_rail", [Part(box(SLAT_X - 0.026, SLAT_X + 0.026, WIN_Y0 - 0.012, WIN_Y1 + 0.012, WIN_Z1 - 0.012, WIN_Z1 + 0.028, 0.004), "matte", C(0xE9E6E0))],
         "decor", coll=coll)
    make("room_blinds_slats", [Part(slats_bm(TILT_OPEN), "thin", C(0xE9E6E0), smooth=0.0)], "decor", coll=coll,
         props={"tilt_open": TILT_OPEN, "tilt_closed": TILT_CLOSED})
    wx, wy = SLAT_X + 0.027, WIN_Y1 - 0.03
    wand = tube(catmull([(wx, wy, WIN_Z1 - 0.01), (wx + 0.004, wy, 1.55), (wx, wy + 0.005, WIN_Z1 - 0.644)]), 0.0035, 10)
    make("room_blinds_wand", [Part(wand, "gloss", C(0xEDEAE4)), Part(cylinder(0.009, 0.03, 16, M=T(wx, wy, WIN_Z1 - 0.03)), "gloss", C(0xEDEAE4))],
         "decor", coll=coll)
    cords = [tube([(SLAT_X - 0.02, WIN_Y0 + 0.22, WIN_Z1), (SLAT_X - 0.02, WIN_Y0 + 0.22, WIN_Z1 - 0.50)], 0.0007, 6),
             tube([(SLAT_X - 0.02, WIN_Y0 + 0.50, WIN_Z1), (SLAT_X - 0.02, WIN_Y0 + 0.50, WIN_Z1 - 0.42)], 0.0007, 6)]
    make("room_blinds_cords", [Part(c, "matte", C(0xD8D4CC)) for c in cords], "decor", coll=coll)


def slats_bm(tilt_deg):
    """All slats as one mesh; each slat is its own strip of quads."""
    bm = bmesh.new()
    th, ns = math.radians(tilt_deg), 6
    for i in range(SLAT_N):
        zc = SLAT_Z0 + (SLAT_Z1 - SLAT_Z0) * i / (SLAT_N - 1)
        rows = []
        for y in (WIN_Y0 + 0.004, WIN_Y1 - 0.004):
            row = []
            for k in range(ns + 1):
                s = (k / ns - 0.5) * SLAT_W
                bow = 0.0016 * (1.0 - (2.0 * s / SLAT_W) ** 2)          # a slat is gently curved
                # flat at 0 degrees; turning about its long edge lifts one edge towards the next slat
                row.append(bm.verts.new((SLAT_X + s * math.cos(th) - bow * math.sin(th), y, zc + s * math.sin(th) + bow * math.cos(th))))
            rows.append(row)
        for k in range(ns):
            bm.faces.new((rows[0][k], rows[1][k], rows[1][k + 1], rows[0][k + 1]))
    bm.normal_update()
    return bm


def set_tilt(obj, tilt_deg):
    """Rewrite the slats' vertex positions for another tilt (the same topology)."""
    bm = slats_bm(tilt_deg)
    co = [c for v in bm.verts for c in v.co]
    obj.data.vertices.foreach_set("co", co)
    obj.data.update()
    bm.free()
