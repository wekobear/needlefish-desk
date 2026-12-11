"""Self-test of dlib: builds a few parts, packs an atlas, exports and reports what came out.
Run: Blender -b --factory-startup --python blender/selftest.py
"""
import json
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from dlib import *  # noqa: E402,F401,F403
import dlib  # noqa: E402

OUT = os.path.join(BUILD, "selftest")
os.makedirs(OUT, exist_ok=True)
reset(samples=32)
palette()
# a real image so the textured path is exercised
img = bpy.data.images.new("tex_test_wood.png", 64, 64)
img.pixels = [((x * 7 + y * 13) % 64) / 64.0 for y in range(64) for x in range(64) for _ in range(3)] + [1.0] * (64 * 64)
img.filepath_raw = os.path.join(TEX, "test_wood.png")
img.file_format = "PNG"
os.makedirs(TEX, exist_ok=True)
img.save()

wood = textured("test_wood.png", "satin")
make("desk_top", [Part(box(-0.8, 0.8, -0.4, 0.4, 0.716, 0.75, bev=0.003), "matte", C(0xC9A07A)),
                  Part(cube((0.04, 0.04, 0.7), bev=0.002, M=T(0.7, 0.3, 0.35)), "satin", C(0x333333))], "desk")
make("desk_mug", [Part(lathe([(0.0, 0.0), (0.05, 0.0), (0.052, 0.09), (0.046, 0.09), (0.045, 0.005), (0.0, 0.005)]),
                      "gloss", C(0xC8963E), M=T(-0.36, 0.0, 0.7525))], "desk")
p = plane(0.6, 0.338)
uv_face_rect(p, (0, 0, 1, 1))
make("screen.test", [Part(p, wood, uv="fixed", wh=(1.777, 1.0), smooth=0)], "desk", at=None)
hinge = pivot("pivot.test", loc=(0.1, 0.1, 0.7525))
make("card.test", [Part(box(-0.05, 0.05, 0.0, 0.09, 0.0, 0.0008), "paper", C(0xEEEEAA), uv="cells")], "desk", at=hinge)
clip("card.flip", hinge, [(1, {"rotation_euler": (0, 0, 0)}), (20, {"rotation_euler": (math.pi, 0, 0)})])
cam = camera("CAM_Test", (0.95, -1.417, 1.26), (0.0, 0.14, 1.075), 39.76, props={"focus": 1.5})
light("L.test", "AREA", (0, 0, 2.5), 200, size=0.3)
pack_all({"desk": 512})
print("GROUPS", {k: sorted(v) for k, v in GROUPS.items()})
for me in bpy.data.meshes:
    if me.name == "desk_mug":
        import numpy as np
        arr = np.zeros(len(me.loops) * 2)
        me.uv_layers["UVMap"].data.foreach_get("uv", arr)
        arr = arr.reshape(-1, 2)
        print("mug uv range", arr.min(axis=0), arr.max(axis=0), "loops", len(me.loops))
path = os.path.join(OUT, "test.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_image_format="WEBP", export_extras=True,
                          export_vertex_color="ACTIVE", export_animation_mode="NLA_TRACKS", export_cameras=True)
data = open(path, "rb").read()
ln = struct.unpack_from("<I", data, 12)[0]
j = json.loads(data[20:20 + ln])
print("GLB bytes", len(data))
for n in j["nodes"]:
    print(" node", n.get("name"), "extras", n.get("extras"), "t", n.get("translation"), "camera", n.get("camera"))
for m in j["meshes"]:
    for p in m["primitives"]:
        print(" prim", m["name"], sorted(p["attributes"]), "mat", p.get("material"))
print("materials", json.dumps(j["materials"])[:700])
print("images", j.get("images"), "ext", j.get("extensionsUsed"))
print("animations", [(a.get("name"), len(a["channels"])) for a in j.get("animations", [])])
print("cameras", j.get("cameras"))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "test.blend"))
if "--render" in sys.argv:
    render(cam, os.path.join(OUT, "test.png"), 640, 360, samples=16)
