"""Builds the whole desk scene.

    Blender -b --factory-startup --python blender/build.py -- [--preview] [--atlas 2048]

build/desk.blend      the scene, its lamps, cameras and clips (what bake.py and stills.py open)
                        bake.py exports it to site/models/desk.glb once every light layer is baked
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Quaternion, Vector  # noqa: E402

import dlib  # noqa: E402
from dlib import BUILD, ROOT, camera, clip, light, pack_all, render, reset, save  # noqa: E402
import scene_desk, scene_items, scene_room, scene_wall  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
GLB = os.path.join(ROOT, "site", "models", "desk.glb")

# Light layers: the window and the screens are the base; every lamp has its own; the base
# again with the blinds closed. Each becomes one baked map per atlas.
LAYERS = ["base", "screenbar", "nightlight", "floor", "shelf", "closed"]
EMISSION_LAYER = {  # material name prefix -> the layer an emissive material belongs to
    "EM_city": "base", "EM_monitor": "base", "EM_laptop": "base", "EM_ipad": "base", "EM_timer": "base", "EM_lcd": "base",
    "EM_led_green": "base", "EM_led_amber": "base", "EM_mic_led": "base",
    "EM_phone": "phone", "EM_screenbar": "screenbar", "EM_nightlight": "nightlight", "EM_floor": "floor", "EM_shelf": "shelf",
    "EM_gamepad": "off", "EM_camera_display": "off", "EM_led_off": "off",
}

# The lamps that stand in for the glowing parts while baking (real lights sample cleanly).
#            name          kind    where                   watts  colour                size (m)
LAMPS = [
    ("L_window", "AREA", (-1.02, -0.770, 1.400), 16.0, (0.64, 0.74, 1.00), (1.10, 0.78), (0.0, -math.pi / 2, 0.0), "base"),
    ("L_screenbar", "AREA", (-0.050, 0.256, 1.252), 9.0, (1.00, 0.86, 0.70), (0.43, 0.02), (math.radians(-12), 0.0, 0.0), "screenbar"),      # down onto the keys, not the wall
    ("L_floor", "POINT", (0.458, 0.117, 1.430), 46.0, (1.00, 0.70, 0.42), 0.030, None, "floor"),
    ("L_shelf", "POINT", (-0.490, 0.345, 1.575), 13.0, (1.00, 0.80, 0.56), 0.028, None, "shelf"),
    ("L_night", "POINT", (-0.608, 0.334, 0.860), 5.0, (1.00, 0.78, 0.52), 0.040, None, "nightlight"),
]

# Cameras, measured on the reference in three.js's frame (y up, -z forward): position,
# orientation, vertical angle for 16:9, and how far the framed object is from the lens.
CAMS = [
    ("CAM_Main", (0.950, 1.260, 1.417), (-0.05462, 0.31316, 0.01804, 0.94796), 39.76, None),
    ("CAM_Focus_chat", (0.342, 1.021, 0.244), (-0.0489, -0.18082, -0.009, 0.98226), 32.27, 0.5635),
    ("CAM_Focus_calendar", (-0.506, 1.175, 0.273), (-0.05221, 0.06966, 0.00365, 0.9962), 22.9, 0.7337),
    ("CAM_Focus_guitar", (1.196, 0.912, -0.104), (-0.10097, 0.40028, -0.03754, 0.91004), 32.27, 0.284),
    ("CAM_Focus_keyboard", (-0.013, 1.204, 0.398), (-0.42262, 0.0, 0.0, 0.90631), 22.9, 0.5939),
    ("CAM_Focus_monitor", (-0.050, 1.073, 0.382), (0.0, 0.0, 0.0, 1.0), 32.27, 0.6543),
    ("CAM_Focus_phone", (-0.014, 1.202, 0.419), (-0.38315, 0.43669, 0.21299, 0.78558), 22.9, 0.5746),
    ("CAM_Focus_timer", (-0.071, 0.946, 0.143), (-0.19008, -0.08555, -0.01663, 0.97789), 22.9, 0.4226),
    ("CAM_Focus_ticket", (-0.474, 1.149, 0.831), (-0.15558, -0.10324, -0.01635, 0.98228), 22.9, 0.8937),
    ("CAM_Focus_camera", (-0.193, 0.930, 0.500), (-0.12649, 0.41308, 0.05805, 0.9), 22.9, 0.4652),
    ("CAM_Focus_badge", (0.276, 1.267, 0.450), (-0.53057, 0.26182, 0.1766, 0.78661), 22.9, 0.5541),
    ("CAM_Focus_stencil", (0.853, 1.102, 0.317), (-0.43045, 0.21634, 0.02776, 0.87587), 32.27, 0.4976),
    ("CAM_Focus_tablet", (-0.331, 0.912, 0.263), (-0.06708, 0.39217, 0.02869, 0.91699), 22.9, 0.4197),
    ("CAM_Focus_pegboard", (0.342, 1.382, 0.479), (-0.02893, 0.55885, 0.01952, 0.82853), 32.27, 1.2527),
    ("CAM_Focus_sketchbook", (0.559, 1.612, 0.269), (-0.70538, -0.04933, -0.04933, 0.70538), 22.9, 0.856),
]

# Parts that move after baking: their light is sampled where they rest (bake.py writes the
# values back), one probe per entry: object, a point on it.
PROBES = {
    "desk_badge_card_body": (0.11, -0.29, 0.7555),
    "desk_stencil_plate_body": (0.44, -0.06, 0.7515),
    "desk_ticket_a_body": (-0.366, -0.004, 0.86),
    "wall_pegboard_poster_body": (-0.820, -0.155, 1.448),
    "wall_pegboard_polaroid_1_body": (-0.819, 0.018, 1.48),
    "wall_pegboard_polaroid_2_body": (-0.817, 0.115, 1.435),
    "wall_pegboard_polaroid_3_body": (-0.815, 0.035, 1.365),
}


def to_blender(p):
    """three.js (y up, -z forward) -> Blender (z up, -y forward)."""
    return Vector((p[0], -p[2], p[1]))


def build_cameras():
    for name, pos, quat, fov, focus in CAMS:
        q = Quaternion((quat[3], quat[0], quat[1], quat[2]))
        eye = to_blender(pos)
        forward = to_blender(q @ Vector((0.0, 0.0, -1.0)))
        camera(name, eye, eye + forward, fov, props={"focus": focus} if focus else None)


def build_lamps():
    for name, kind, loc, power, color, size, rot, layer in LAMPS:
        size, size_y = size if isinstance(size, tuple) else (size, size)
        light(name, kind, loc, power, color, size=size, size_y=size_y, rot=rot or (0, 0, 0), lg=layer)


def build_clips():
    r = math.radians
    clip("lamp_swing", bpy.data.objects["lamp_floor_shade"],
         [(1, {"rotation_euler": (0, 0, 0)}), (10, {"rotation_euler": (r(7), 0, 0)}), (22, {"rotation_euler": (r(-5.2), 0, 0)}),
          (34, {"rotation_euler": (r(3.6), 0, 0)}), (48, {"rotation_euler": (r(-2), 0, 0)}), (60, {"rotation_euler": (r(0.8), 0, 0)}), (72, {"rotation_euler": (0, 0, 0)})])
    ph = bpy.data.objects["desk_phone"]
    keys = [(1, {"location": tuple(ph.location), "rotation_euler": tuple(ph.rotation_euler)})]
    for i in range(1, 27):                       # a buzz: tiny shivers that die down
        a, dz = r(1.1) * (1 - i / 28) * (1 if i % 2 else -1), 0.0006 * (1 if i % 2 else -1) * (1 - i / 28)
        keys.append((1 + i * 1.0, {"location": (ph.location.x, ph.location.y, ph.location.z + dz), "rotation_euler": (ph.rotation_euler.x, ph.rotation_euler.y, ph.rotation_euler.z + a)}))
    keys.append((28, {"location": tuple(ph.location), "rotation_euler": tuple(ph.rotation_euler)}))
    clip("phone_buzz", ph, keys)
    kn, rest = bpy.data.objects["desk_timer_knob"], None
    rest = tuple(kn.location)
    clip("timer_press", kn, [(1, {"location": rest}), (4, {"location": (rest[0] - 0.0022, rest[1], rest[2])}), (9, {"location": rest})])
    tk = bpy.data.objects["desk_ticket_a"]
    clip("ticket_out", tk, [(1, {"location": tuple(tk.location), "rotation_euler": tuple(tk.rotation_euler)}),
                            (19, {"location": (tk.location.x - 0.014, tk.location.y + 0.002, tk.location.z + 0.060), "rotation_euler": (r(24), r(-16), r(-8))})])  # its foot still in the mug
    clip("camera_turn", bpy.data.objects["desk_camera_turn"], [(1, {"rotation_euler": (0, 0, 0)}), (28, {"rotation_euler": (0, 0, r(50))})])        # it turns to face the visitor
    clip("camera_screen", bpy.data.objects["desk_camera_screen"], [(1, {"rotation_euler": (0, 0, r(90))}), (28, {"rotation_euler": (r(38), 0, r(44))})])   # and its screen swings out, tilted up
    bc = bpy.data.objects["desk_badge_card"]
    clip("badge_flip", bc, [(1, {"location": tuple(bc.location), "rotation_euler": (0, r(180), r(26.6))}),         # over, about its long axis: it lands where it lay
                            (10, {"location": (bc.location.x, bc.location.y, bc.location.z + 0.022), "rotation_euler": (0, r(90), r(26.6))}),
                            (19, {"location": tuple(bc.location), "rotation_euler": (0, 0, r(26.6))})])
    clip("stencil_present", bpy.data.objects["desk_stencil_plate"],
         [(1, {"location": (0.440, -0.0603, 0.7507), "rotation_euler": (0, 0, r(-29.5))}),
          (12, {"location": (0.58, -0.072, 0.788), "rotation_euler": (r(14), r(-8), r(20))}),
          (27, {"location": (0.718, -0.085, 0.7515), "rotation_euler": (0, 0, r(74.0))})])
    clip("sketch_turn", bpy.data.objects["desk_sketchbook_leaf"], [(1, {"rotation_euler": (0, 0, 0)}), (23, {"rotation_euler": (0, r(-180), 0)})])


def tag_layers():
    """Every emissive material learns its layer and strength, for the baker and the stills."""
    for key, m in dlib.MAT.items():
        if "emit_strength" in m.keys():
            layer = next((v for k, v in EMISSION_LAYER.items() if key.startswith(k)), "off")
            m["layer"] = layer


def finish(atlas=2048):
    pack_all({"desk": atlas, "decor": atlas, "room": atlas})
    sc = bpy.context.scene
    for group, names in dlib.GROUPS.items():
        sc["lm_" + group] = sorted(names)
    sc["lm_layers"] = LAYERS
    sc["probes"] = json_dumps(PROBES)
    for ob in bpy.data.objects:
        if ob.name in PROBES:
            ob["probe_at"] = PROBES[ob.name]
    if "--atlas-report" in ARGS:                # what takes the room in the light maps
        for group in ("desk", "decor", "room"):
            items = sorted((it for it in dlib.ITEMS if it["group"] == group), key=lambda it: -(it["rect"][2] * it["rect"][3]))
            print("[atlas] %s: %.0f kpx2 in %d items" % (group, sum(it["rect"][2] * it["rect"][3] for it in items) / 1e3, len(items)))
            for it in items[:22]:
                x, y, w, h = it["rect"]
                print("   %7.0f kpx2 %4.0fx%-4.0f %s" % (w * h / 1e3, w, h, it["name"]))


def json_dumps(value):
    import json
    return json.dumps(value)


def main():
    reset()
    dlib.palette()
    scene_room.build()
    scene_desk.build()
    scene_items.build()
    scene_wall.build()
    build_lamps()
    build_cameras()
    build_clips()
    tag_layers()
    atlas = int(ARGS[ARGS.index("--atlas") + 1]) if "--atlas" in ARGS else 2048
    finish(atlas)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    tris = sum(len(o.data.polygons) for o in meshes)
    print("[build] %d mesh objects, %d faces, %d materials" % (len(meshes), tris, len(dlib.MAT)))
    save(os.path.join(BUILD, "desk.blend"))
    if "--preview" in ARGS:
        dlib.set_emission({"base"})             # screens only: the lamps are real lights here
        render(bpy.data.objects["CAM_Main"], os.path.join(BUILD, "preview_main.png"), 1200, 667, samples=96)
        dlib.set_emission(set(LAYERS) | {"phone", "off"})
main()
