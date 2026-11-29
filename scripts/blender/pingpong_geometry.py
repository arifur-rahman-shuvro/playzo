"""Mini Ping Pong geometry: table (+net, posts) and paddle, exported as glTF binaries.

Usage: python3 scripts/blender/pingpong_geometry.py <out_dir>
Materials are NOT exported on purpose: the game assigns PBR materials/textures in code
(so quality presets can swap 2K/1K maps). Node names are the contract with the game code.

Blender is Z-up; the glTF exporter converts to Y-up:  gltf(x, y, z) = blender(x, z, -y).
Table: width along X, length along Blender Y (gltf Z), playing surface at height 0.76 m.
Paddle: blade face normal = gltf +Z (red side), handle toward gltf -Y, blade centre at origin.
"""
import math
import sys
from pathlib import Path

import bpy
import bmesh  # noqa: E402  (must come after bpy)

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

TW, TL, TH = 1.525, 2.74, 0.76  # width, length, playing-surface height
THICK = 0.025
NET_H = 0.1525
NET_OVER = 0.1525  # net extends past each side


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def active(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def box(name, size, loc, bevel=0.0, seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        m = o.modifiers.new("b", "BEVEL")
        m.width = bevel
        m.segments = seg
        m.limit_method = "ANGLE"
        active(o)
        bpy.ops.object.modifier_apply(modifier="b")
    bpy.ops.object.shade_smooth()
    try:
        bpy.ops.object.shade_auto_smooth(angle=math.radians(35))
    except Exception:
        pass
    return o


def cyl(name, r, h, loc, rot=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    try:
        bpy.ops.object.shade_auto_smooth(angle=math.radians(35))
    except Exception:
        pass
    return o


def uv_planar_top(o, w, l):
    """UV every face by its XY position so a texture spans the whole top (u = width, v = length)."""
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            x, y = lp.vert.co.x, lp.vert.co.y
            lp[uv].uv = ((x + w / 2) / w, (y + l / 2) / l)
    bm.to_mesh(me)
    bm.free()


def export(path, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="NONE",
        export_yup=True,
        export_cameras=False,
        export_lights=False,
    )
    print("exported", path)


# ------------------------------ TABLE ------------------------------
clear()
objs = []

# Playing surface: a slightly raised plane so the texture maps 1:1 (edges stay dark on the body).
bpy.ops.mesh.primitive_grid_add(x_subdivisions=1, y_subdivisions=1, size=1, location=(0, 0, TH))
surf = bpy.context.active_object
surf.name = "table_surface"
surf.scale = (TW, TL, 1)
bpy.ops.object.transform_apply(scale=True)
uv_planar_top(surf, TW, TL)
objs.append(surf)

body = box("table_body", (TW, TL, THICK), (0, 0, TH - THICK / 2 - 0.0004), bevel=0.0035, seg=3)
objs.append(body)

# Under-frame / apron
apron = box("table_frame", (TW - 0.12, TL - 0.30, 0.05), (0, 0, TH - THICK - 0.025), bevel=0.004)
objs.append(apron)

# Legs, cross bars, leveling feet
leg_x, leg_y = TW / 2 - 0.12, TL / 2 - 0.34
leg_h = TH - THICK - 0.05
for i, (sx, sy) in enumerate([(1, 1), (-1, 1), (1, -1), (-1, -1)]):
    objs.append(box(f"table_leg_{i}", (0.06, 0.06, leg_h - 0.02), (sx * leg_x, sy * leg_y, 0.02 + (leg_h - 0.02) / 2), bevel=0.006))
    objs.append(cyl(f"table_foot_{i}", 0.026, 0.02, (sx * leg_x, sy * leg_y, 0.01)))
for j, sy in enumerate([1, -1]):
    objs.append(box(f"table_crossbar_{j}", (2 * leg_x, 0.04, 0.04), (0, sy * leg_y, 0.20), bevel=0.004))
objs.append(box("table_longbar", (0.04, 2 * leg_y, 0.04), (0, 0, 0.20), bevel=0.004))

# Net: mesh plane (alpha-tested texture) + white tape + posts and clamps
net_w = TW + 2 * NET_OVER
bpy.ops.mesh.primitive_grid_add(x_subdivisions=1, y_subdivisions=1, size=1, location=(0, 0, TH + NET_H / 2 - 0.006), rotation=(math.radians(90), 0, 0))
net = bpy.context.active_object
net.name = "net_mesh"
net.scale = (net_w, NET_H - 0.012, 1)
bpy.ops.object.transform_apply(scale=True)
# UV: u along width, v along height
me = net.data
bm = bmesh.new()
bm.from_mesh(me)
uvl = bm.loops.layers.uv.verify()
for f in bm.faces:
    for lp in f.loops:
        lp[uvl].uv = ((lp.vert.co.x + net_w / 2) / net_w, (lp.vert.co.z - (TH + 0.006)) / (NET_H - 0.012))
bm.to_mesh(me)
bm.free()
objs.append(net)
objs.append(box("net_tape_top", (net_w, 0.004, 0.015), (0, 0, TH + NET_H - 0.0075), bevel=0.0015, seg=2))
objs.append(box("net_tape_bottom", (net_w, 0.003, 0.004), (0, 0, TH + 0.003), bevel=0.001, seg=2))
for j, sx in enumerate([1, -1]):
    px = sx * (TW / 2 + NET_OVER)
    objs.append(cyl(f"net_post_{j}", 0.0095, NET_H + 0.025, (px + sx * 0.012, 0, TH + (NET_H + 0.025) / 2)))
    objs.append(box(f"net_clamp_{j}", (0.05, 0.04, 0.035), (sx * (TW / 2 - 0.018), 0, TH - THICK / 2 - 0.002), bevel=0.004))

export(out / "table.glb", objs)

# ------------------------------ PADDLE ------------------------------
clear()


def blade_outline(w, h, n=64, p=2.6):
    """Superellipse outline (slightly taller than wide)."""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        x = (w / 2) * math.copysign(abs(c) ** (2 / p), c)
        y = (h / 2) * math.copysign(abs(s) ** (2 / p), s)
        pts.append((x, y))
    return pts


def blade_disc(name, w, h, thick, z_center, material_uv_scale=1.0):
    pts = blade_outline(w, h)
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bot = [bm.verts.new((x, y, z_center - thick / 2)) for x, y in pts]
    top = [bm.verts.new((x, y, z_center + thick / 2)) for x, y in pts]
    bm.faces.new(bot[::-1])
    bm.faces.new(top)
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            lp[uvl].uv = (lp.vert.co.x / w + 0.5, lp.vert.co.y / h + 0.5)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    # round the edges
    bv = o.modifiers.new("b", "BEVEL")
    bv.width = min(thick * 0.35, 0.0012)
    bv.segments = 2
    active(o)
    bpy.ops.object.modifier_apply(modifier="b")
    bpy.ops.object.shade_smooth()
    return o


BW, BH = 0.150, 0.157  # blade
wood = blade_disc("paddle_blade", BW, BH, 0.0058, 0.0)
rubber_red = blade_disc("paddle_rubber_red", BW - 0.002, BH - 0.002, 0.0042, 0.0058 / 2 + 0.0021)
rubber_black = blade_disc("paddle_rubber_black", BW - 0.002, BH - 0.002, 0.0042, -(0.0058 / 2 + 0.0021))

# Handle: flared, tapered box with a rounded end, toward -Y (blender) -> we later rotate so it ends up gltf -Y
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -(BH / 2 + 0.045), 0))
handle = bpy.context.active_object
handle.name = "paddle_handle"
handle.scale = (0.027, 0.100, 0.021)
bpy.ops.object.transform_apply(scale=True)
bv = handle.modifiers.new("b", "BEVEL")
bv.width = 0.007
bv.segments = 4
active(handle)
bpy.ops.object.modifier_apply(modifier="b")
bpy.ops.object.shade_smooth()

# The paddle is modelled with blade normal along Blender Z and handle along Blender -Y.
# glTF conversion maps blender (x, y, z) -> gltf (x, z, -y): that would put the normal on gltf Y.
# Rotate everything +90deg about X first so that blender (x, y, z) = gltf (x, -z', y') works out:
objs = [wood, rubber_red, rubber_black, handle]
for o in objs:
    o.rotation_euler = (math.radians(90), 0, 0)
active(objs[0])
for o in objs:
    o.select_set(True)
bpy.ops.object.transform_apply(rotation=True)
export(out / "paddle.glb", objs)
