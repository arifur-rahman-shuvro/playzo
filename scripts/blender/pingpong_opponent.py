"""Mini Ping Pong opponent: a rigid-part mannequin (no skin) exported as a glTF node hierarchy.

Usage: python3 scripts/blender/pingpong_opponent.py <out_dir>   -> models/opponent.glb
Every body part is its own mesh whose node origin is the JOINT pivot, so the game animates it by rotating nodes
(procedural 2-bone IK for the playing arm). Rest pose: A-pose, faces glTF +Z, feet on y=0, ~1.76 m tall.
Node names are the contract: pelvis > spine > (neck > head), (shoulder_L/R > upperarm_L/R > forearm_L/R > hand_L/R),
(hip_L/R > thigh_L/R > shin_L/R > foot_L/R). The character's RIGHT hand (hand_R) holds the paddle.
Materials are assigned in code by node-name prefix (skin / shirt / shorts / shoes / hair).
"""
import math, sys
from pathlib import Path
import bpy
import bmesh  # noqa: E402

out = Path(sys.argv[1]); (out / "models").mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
objs = {}


def part(name, parent, joint, kind, size, offset=(0, 0, 0), rot=(0, 0, 0)):
    """joint: local position of the node origin in the parent's space. size/offset define the mesh around that origin."""
    bm = bmesh.new()
    if kind == "capsule":  # size = (radius, length): extends downward (-Z) from the joint
        r, ln = size
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
        for v in bm.verts:
            z = v.co.z
            v.co.x *= r; v.co.y *= r
            v.co.z = z * r + (-(ln - 2 * r) / 2 if z < 0 else (ln - 2 * r) / 2) * 0 + 0
        # stretch: push top/bottom caps apart to make a capsule
        for v in bm.verts:
            v.co.z += (0.5 * (ln - 2 * r)) * (1 if v.co.z > 0 else -1)
        for v in bm.verts:
            v.co.z -= ln / 2 + 0.0  # hang below the joint
    elif kind == "ellipsoid":  # size = (rx, ry, rz) centred at offset
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1.0)
        for v in bm.verts:
            v.co.x = v.co.x * size[0] + offset[0]; v.co.y = v.co.y * size[1] + offset[1]; v.co.z = v.co.z * size[2] + offset[2]
    elif kind == "box":  # size = full dims, centred at offset (rounded by a bevel below)
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x = v.co.x * size[0] + offset[0]; v.co.y = v.co.y * size[1] + offset[1]; v.co.z = v.co.z * size[2] + offset[2]
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(size) * 0.35, segments=3, affect="EDGES")
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    if parent: o.parent = objs[parent]
    o.location = joint; o.rotation_euler = rot
    objs[name] = o
    return o


S = 1.0
# Blender coords (Z up, character faces -Y). Character right = -X.
part("pelvis", None, (0, 0, 0.95), "ellipsoid", (0.17, 0.11, 0.11), (0, 0, 0.0))
part("shorts_pelvis", "pelvis", (0, 0, 0), "ellipsoid", (0.185, 0.125, 0.14), (0, 0, -0.04))
part("spine", "pelvis", (0, 0, 0.06), "ellipsoid", (0.17, 0.10, 0.27), (0, 0, 0.20))
part("shirt_chest", "spine", (0, 0, 0), "ellipsoid", (0.19, 0.115, 0.27), (0, -0.002, 0.21))
part("neck", "spine", (0, 0, 0.47), "capsule", (0.045, 0.10))
for pre, sx in (("R", -1), ("L", 1)):
    part(f"shoulder_{pre}", "spine", (sx * 0.20, 0, 0.42), "ellipsoid", (0.06, 0.06, 0.06))
    part(f"upperarm_{pre}", f"shoulder_{pre}", (0, 0, 0), "capsule", (0.045, 0.30), rot=(0, math.radians(-sx * 22), 0))
    part(f"forearm_{pre}", f"upperarm_{pre}", (0, 0, -0.29), "capsule", (0.038, 0.27))
    part(f"hand_{pre}", f"forearm_{pre}", (0, 0, -0.26), "ellipsoid", (0.04, 0.025, 0.055), (0, 0, -0.045))
    part(f"hip_{pre}", "pelvis", (sx * 0.09, 0, -0.05), "ellipsoid", (0.01, 0.01, 0.01))
    part(f"thigh_{pre}", f"hip_{pre}", (0, 0, 0), "capsule", (0.075, 0.44))
    part(f"shorts_leg_{pre}", f"thigh_{pre}", (0, 0, 0), "capsule", (0.085, 0.27))
    part(f"shin_{pre}", f"thigh_{pre}", (0, 0, -0.44), "capsule", (0.055, 0.43))
    part(f"foot_{pre}", f"shin_{pre}", (0, 0, -0.42), "ellipsoid", (0.05, 0.12, 0.045), (0, -0.04, -0.025))
    part(f"shoes_{pre}", f"foot_{pre}", (0, 0, 0), "ellipsoid", (0.056, 0.135, 0.05), (0, -0.04, -0.028))
part("head", "neck", (0, 0, 0.10), "ellipsoid", (0.085, 0.1, 0.11), (0, 0, 0.10))
part("hair_cap", "head", (0, 0, 0), "ellipsoid", (0.09, 0.105, 0.085), (0, 0.012, 0.155))
# facial hints so the head reads as facing the player (small ear/nose bumps)
part("skin_nose", "head", (0, 0, 0), "ellipsoid", (0.014, 0.018, 0.02), (0, -0.098, 0.09))
for pre, sx in (("R", -1), ("L", 1)):
    part(f"skin_ear_{pre}", "head", (0, 0, 0), "ellipsoid", (0.012, 0.02, 0.03), (sx * 0.085, 0.005, 0.09))
# shift so the lowest foot point is at z=0 (A-pose feet slightly below pelvis chain): standing height check
bpy.context.view_layer.update()
for o in objs.values(): o.select_set(True)
bpy.context.view_layer.objects.active = objs["pelvis"]
tris = sum(len(o.data.polygons) for o in objs.values())
print("approx polys", tris)
bpy.ops.export_scene.gltf(filepath=str(out / "models" / "opponent.glb"), export_format="GLB", use_selection=True,
                          export_materials="NONE", export_yup=True, export_apply=True)
print("exported opponent")
