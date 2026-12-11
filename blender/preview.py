"""Renders scene cameras the way the page lights them, to compare the two pictures.

    Blender -b --factory-startup --python blender/preview.py -- [--dimmer 0.5] [--on base,screenbar,floor]
                                                              [--closed] [--samples 128] [--size 1440x810] CAM ...

build/desk.blend → build/preview/<camera>[_<state>].png

The page adds baked light layers with weights; here the same lamps light the scene directly,
so a difference between the two pictures is a difference in the page's shading, not in the
scene. With no camera named, CAM_Main is rendered.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402

import dlib  # noqa: E402
from dlib import BUILD  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OPTIONS = ("--dimmer", "--on", "--samples", "--size")


def arg(name, default):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


def option(i):
    """the argument at i is the value of an option"""
    return i > 0 and ARGS[i - 1] in OPTIONS


DIMMER = float(arg("--dimmer", 0.5))
ON = arg("--on", "base,screenbar,nightlight,floor,shelf").split(",")
SAMPLES = int(arg("--samples", 128))
W, H = [int(v) for v in arg("--size", "1440x810").split("x")]
CAMERAS = [a for i, a in enumerate(ARGS) if not a.startswith("--") and not option(i)] or ["CAM_Main"]

bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, "desk.blend"))
sc = dlib.use_gpu()
lamps = {ob["lg"] for ob in bpy.data.objects if ob.type == "LIGHT" and ob["lg"] != "base"}       # a lamp's own glowing parts
for ob in bpy.data.objects:
    if ob.type == "LIGHT":
        on = ob["lg"] in ON or ("closed" in ON and ob["lg"] == "base")
        ob.data.energy = ob["power"] * DIMMER if on else 0.0
dlib.set_emission(set(ON) | {"phone", "off"})
for m in dlib.MAT.values():                       # a lamp's glow follows its dimmer, as on the page
    if "emit_strength" in m.keys() and m.get("layer") in lamps:
        dlib._bsdf(m)[1].inputs["Emission Strength"].default_value = m["emit_strength"] * DIMMER
import scene_room  # noqa: E402
scene_room.set_tilt(bpy.data.objects["room_blinds_slats"], scene_room.TILT_CLOSED if "closed" in ON else scene_room.TILT_OPEN)

out = os.path.join(BUILD, "preview")
os.makedirs(out, exist_ok=True)
state = "%s_d%g" % ("+".join(ON), DIMMER) + ("_closed" if "closed" in ON else "")
for name in CAMERAS:
    cam = bpy.data.objects.get(name)
    if cam is None:
        print("[preview] no camera called", name)
        continue
    path = os.path.join(out, "%s_%s.png" % (name, state))
    dlib.render(cam, path, W, H, samples=SAMPLES)
    print("[preview]", path)
