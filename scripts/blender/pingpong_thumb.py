"""Photoreal thumbnail for Mini Ping Pong (Cycles): paddle + ball over the table, shallow depth of field.

Usage: python3 scripts/blender/pingpong_thumb.py <asset_dir> <out_png> [samples] [width]
Imports the shipped glTF models and textures, so the thumbnail always matches the game assets.
"""
import math, sys
from pathlib import Path
import bpy

root = Path(sys.argv[1]); out = sys.argv[2]
samples = int(sys.argv[3]) if len(sys.argv) > 3 else 96
W = int(sys.argv[4]) if len(sys.argv) > 4 else 1600
H = int(W * 0.75)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = samples; sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.view_settings.view_transform = "Filmic" if False else "AgX"
sc.view_settings.look = "AgX - Medium High Contrast" if "AgX - Medium High Contrast" in [k.name for k in sc.view_settings.bl_rna.properties["look"].enum_items] else "None"


def img(rel, srgb=True):
    i = bpy.data.images.load(str(root / rel)); i.colorspace_settings.name = "sRGB" if srgb else "Non-Color"; return i


def mat(name, base=None, color=(0.5, 0.5, 0.5), rough=0.5, normal=None, nstr=0.4, spec=0.5, clearcoat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Base Color"].default_value = (*color, 1)
    if clearcoat:
        b.inputs["Coat Weight"].default_value = clearcoat
    if base:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img(base); nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if normal:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img(normal, False)
        n = nt.nodes.new("ShaderNodeNormalMap"); n.inputs["Strength"].default_value = nstr
        nt.links.new(t.outputs["Color"], n.inputs["Color"]); nt.links.new(n.outputs["Normal"], b.inputs["Normal"])
    return m


def load(glb):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(root / "models" / glb))
    return [o for o in bpy.data.objects if o not in before]


table = load("table.glb")
mats = {
    "top": mat("top", "tex/table-top-color.webp", rough=0.42, normal="tex/table-top-normal.webp", nstr=0.25, clearcoat=0.15),
    "body": mat("body", color=(0.02, 0.07, 0.15), rough=0.5),
    "metal": mat("metal", color=(0.12, 0.13, 0.15), rough=0.35),
    "tape": mat("tape", color=(0.85, 0.85, 0.82), rough=0.6),
}
net = mat("net", "tex/net-alpha.webp", rough=0.9)
nt = net.node_tree; tex = [n for n in nt.nodes if n.type == "TEX_IMAGE"][0]
nt.links.new(tex.outputs["Alpha"], nt.nodes["Principled BSDF"].inputs["Alpha"]); net.blend_method = "BLEND" if hasattr(net, "blend_method") else None
for o in table:
    if o.type != "MESH": continue
    o.data.materials.clear()
    if o.name == "table_surface": o.data.materials.append(mats["top"])
    elif o.name == "net_mesh": o.data.materials.append(net)
    elif o.name.startswith("net_tape"): o.data.materials.append(mats["tape"])
    elif o.name.startswith("table_body"): o.data.materials.append(mats["body"])
    else: o.data.materials.append(mats["metal"])

pad = load("paddle.glb")
wood = mat("wood", "tex/paddle-wood-color.webp", rough=0.55)
red = mat("red", "tex/paddle-red-color.webp", rough=0.4, normal="tex/paddle-red-normal.webp", nstr=0.8)
blk = mat("blk", "tex/paddle-black-color.webp", rough=0.4, normal="tex/paddle-black-normal.webp", nstr=0.8)
holder = bpy.data.objects.new("paddle_root", None); bpy.context.collection.objects.link(holder)
for o in pad:
    if o.type == "MESH":
        o.data.materials.clear()
        o.data.materials.append(red if o.name == "paddle_rubber_red" else blk if o.name == "paddle_rubber_black" else wood)
    if o.parent is None: o.parent = holder
holder.location = (-0.02, -0.30, 0.76 + 0.15)
holder.rotation_euler = (math.radians(-12), math.radians(8), math.radians(24))

# ball
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.02, location=(0.17, -0.52, 0.76 + 0.115), segments=64, ring_count=32)
ball = bpy.context.active_object; bpy.ops.object.shade_smooth()
ball.data.materials.append(mat("ball", "tex/ball-color.webp", rough=0.22, clearcoat=0.6))
ball.rotation_euler = (0.5, 0.3, 0.9)

# lights
def area(name, loc, target, energy, size, color):
    ld = bpy.data.lights.new(name, "AREA"); ld.energy = energy; ld.size = size; ld.color = color
    lo = bpy.data.objects.new(name, ld); lo.location = loc; bpy.context.collection.objects.link(lo)
    c = lo.constraints.new("TRACK_TO"); c.target = target; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
tgt = bpy.data.objects.new("tgt", None); tgt.location = (0.05, -0.3, 0.9); bpy.context.collection.objects.link(tgt)
area("key", (-0.9, -0.9, 1.7), tgt, 120, 1.4, (1.0, 0.95, 0.9))
area("rim", (1.1, 0.5, 1.2), tgt, 220, 0.8, (0.45, 0.4, 1.0))
area("fill", (0.9, -1.2, 1.0), tgt, 25, 1.6, (0.8, 0.9, 1.0))
sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.015, 0.03, 1)

# camera with depth of field on the ball
cam = bpy.data.cameras.new("c"); cam.lens = 58; cam.dof.use_dof = True; cam.dof.focus_object = ball; cam.dof.aperture_fstop = 5.6
co = bpy.data.objects.new("c", cam); co.location = (0.42, -1.22, 0.76 + 0.26); bpy.context.collection.objects.link(co)
c = co.constraints.new("TRACK_TO"); aim = bpy.data.objects.new("aim", None); aim.location = (0.04, -0.28, 0.76 + 0.12); bpy.context.collection.objects.link(aim)
c.target = aim; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
sc.camera = co
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print("saved", out)
