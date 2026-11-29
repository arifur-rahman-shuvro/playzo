"""PLAYZO photoreal asset renders (Blender Cycles, path traced).

Usage:  python3 scripts/blender/render_assets.py <hero|og|empty> <out.png> [width] [samples]

Requires `pip install bpy`. Lighting is procedural (area-light softboxes + dark world) because
no HDRI is bundled; swap `set_world()` for an HDRI environment texture if you have a CC0 .hdr file.
No text is rendered. Post-processing (vignette, left-side falloff, grain) lives in post_process.py.
"""
import math
import sys

import bpy
from mathutils import Vector

kind = sys.argv[1]
out = sys.argv[2]
width = int(sys.argv[3]) if len(sys.argv) > 3 else None
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 192

SIZES = {"hero": (1920, 1100), "og": (1200, 630), "empty": (1000, 700)}
W0, H0 = SIZES[kind]
if width:
    H0 = round(H0 * width / W0)
    W0 = width

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def rgb(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c]
    return (*lin, 1.0)


def mat(name, base, rough=0.5, metal=0.0, trans=0.0, ior=1.45, coat=0.0, coat_rough=0.03, aniso=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = base
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["IOR"].default_value = ior
    if trans:
        b.inputs["Transmission Weight"].default_value = trans
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    if aniso:
        b.inputs["Anisotropic"].default_value = aniso
    return m


def active(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def smooth(o, angle=35):
    active(o)
    try:
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
    except Exception:
        bpy.ops.object.shade_smooth()


def rounded_box(name, size, bevel, material, loc=(0, 0, 0), rot=(0, 0, 0), seg=8):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    bv = o.modifiers.new("bevel", "BEVEL")
    bv.width = bevel
    bv.segments = seg
    bv.limit_method = "ANGLE"
    active(o)
    bpy.ops.object.modifier_apply(modifier="bevel")
    smooth(o)
    o.data.materials.append(material)
    return o


PIPS = {
    1: [(0, 0)],
    2: [(-0.5, -0.5), (0.5, 0.5)],
    3: [(-0.5, -0.5), (0, 0), (0.5, 0.5)],
    4: [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)],
    5: [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5), (0, 0)],
    6: [(-0.5, -0.5), (-0.5, 0), (-0.5, 0.5), (0.5, -0.5), (0.5, 0), (0.5, 0.5)],
}
FACES = {  # value: (normal, u axis, v axis)
    1: ((0, 0, 1), (1, 0, 0), (0, 1, 0)),
    6: ((0, 0, -1), (1, 0, 0), (0, 1, 0)),
    2: ((1, 0, 0), (0, 1, 0), (0, 0, 1)),
    5: ((-1, 0, 0), (0, 1, 0), (0, 0, 1)),
    3: ((0, 1, 0), (1, 0, 0), (0, 0, 1)),
    4: ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
}


def glass_die(h, loc, rot, material):
    d = rounded_box("die", (2 * h,) * 3, 0.16 * h, material, loc, rot, seg=10)
    pips = []
    r = 0.17 * h
    for val, (n, u, v) in FACES.items():
        for pu, pv in PIPS[val]:
            p = Vector(n) * (h + 0.35 * r) + Vector(u) * pu * h * 1.05 + Vector(v) * pv * h * 1.05
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=32, ring_count=16, location=(0, 0, 0))
            s = bpy.context.active_object
            s.location = p
            pips.append(s)
    # pips live in the die's local frame: parent then apply
    for s in pips:
        s.parent = d
    bpy.context.view_layer.update()
    for s in pips:
        mw = s.matrix_world.copy()
        s.parent = None
        s.matrix_world = mw
    active(pips[0])
    for s in pips:
        s.select_set(True)
    bpy.context.view_layer.objects.active = pips[0]
    bpy.ops.object.join()
    cutter = bpy.context.active_object
    bm = d.modifiers.new("pips", "BOOLEAN")
    bm.operation = "DIFFERENCE"
    bm.solver = "EXACT"
    bm.object = cutter
    active(d)
    bpy.ops.object.modifier_apply(modifier="pips")
    bpy.data.objects.remove(cutter, do_unlink=True)
    smooth(d, 40)
    return d


def sphere(name, r, loc, material):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=96, ring_count=48, location=loc)
    o = bpy.context.active_object
    o.name = name
    smooth(o, 80)
    o.data.materials.append(material)
    return o


def floor(material, size=60):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    o = bpy.context.active_object
    o.data.materials.append(material)
    return o


def area(name, loc, target, power, color, size, shape="RECTANGLE", size_y=None):
    bpy.ops.object.light_add(type="AREA", location=loc)
    L = bpy.context.active_object
    L.name = name
    L.data.energy = power
    L.data.color = color[:3]
    L.data.shape = shape
    L.data.size = size
    if size_y:
        L.data.size_y = size_y
    d = Vector(target) - Vector(loc)
    L.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return L


def set_world(color=(0.004, 0.005, 0.011)):
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (*color, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = w


def camera(loc, target, lens=85, shift_x=0.0, shift_y=0.0, fstop=0.6, focus=None):
    bpy.ops.object.camera_add(location=loc)
    c = bpy.context.active_object
    c.data.lens = lens
    c.data.shift_x = shift_x
    c.data.shift_y = shift_y
    c.data.dof.use_dof = True
    c.data.dof.aperture_fstop = fstop
    c.data.dof.focus_distance = focus or (Vector(target) - Vector(loc)).length
    c.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.camera = c
    return c


GLASS = mat("glass", rgb("#cfd6ff"), rough=0.02, trans=1.0, ior=1.52)
OBSIDIAN = mat("obsidian", rgb("#050507"), rough=0.04, coat=1.0, coat_rough=0.02, ior=1.5)
CERAMIC = mat("ceramic", rgb("#b9b6c4"), rough=0.42, coat=0.35, coat_rough=0.2)
ALU = mat("aluminium", rgb("#c9ccd6"), rough=0.3, metal=1.0, aniso=0.85)
FLOOR = mat("floor", rgb("#07090f"), rough=0.1, coat=0.4, coat_rough=0.1)

set_world()

if kind in ("hero", "og"):
    floor(FLOOR)
    glass_die(0.8, (0.1, 0.0, 0.8), (0, 0, math.radians(28)), GLASS)
    rounded_box("obsidian", (1.7, 1.7, 1.7), 0.07, OBSIDIAN, (-1.75, 1.3, 0.85), (0, 0, math.radians(-18)))
    rounded_box("tile", (2.0, 2.0, 0.16), 0.05, CERAMIC, (1.55, -1.25, 0.08), (0, 0, math.radians(18)))
    if kind == "hero":
        sphere("alu", 0.55, (-0.55, -1.7, 0.55), ALU)
    area("violet_rim", (6.5, 3.5, 6.5), (0, 0, 0.8), 6500, (0.6, 0.42, 1.0), 4.5)
    area("violet_front", (5, -7, 3.5), (0.5, 0, 0.6), 1800, (0.55, 0.4, 1.0), 3)
    area("blue_fill", (-7, -5, 1.6), (0, 0, 0.6), 900, (0.22, 0.45, 1.0), 4.5)
    area("top_strip", (0.5, -2.5, 8.5), (0, 0, 0.5), 700, (0.8, 0.86, 1.0), 6, "RECTANGLE", 1.4)
    area("back_strip", (-1, 6.5, 3), (0, 0, 1), 500, (0.6, 0.5, 1.0), 5, "RECTANGLE", 1.2)
    if kind == "hero":
        camera((0, -25, 9.5), (0, 0, 0.7), lens=85, shift_x=-0.2, shift_y=0.0, fstop=0.4, focus=26.7)
    else:
        camera((0, -25, 9.5), (0, 0, 0.7), lens=85, shift_x=-0.3, shift_y=0.0, fstop=0.5, focus=26.7)
else:  # empty library: dark display tray, violet spotlight, blank tile + one glass die
    floor(mat("room", rgb("#0a0c14"), rough=0.5), 80)
    tray = rounded_box("tray", (7.0, 4.4, 0.34), 0.12, mat("tray", rgb("#2a3045"), rough=0.28, metal=1.0), (0, 0, 0.17), seg=8)
    cut = rounded_box("recess", (6.3, 3.7, 0.3), 0.08, OBSIDIAN, (0, 0, 0.38), seg=6)
    bm = tray.modifiers.new("r", "BOOLEAN")
    bm.operation = "DIFFERENCE"
    bm.solver = "EXACT"
    bm.object = cut
    active(tray)
    bpy.ops.object.modifier_apply(modifier="r")
    bpy.data.objects.remove(cut, do_unlink=True)
    smooth(tray, 40)
    rounded_box("tile", (2.1, 2.1, 0.14), 0.04, CERAMIC, (0, 0.0, 0.31), (0, 0, math.radians(8)))
    glass_die(0.5, (2.0, -0.95, 0.64), (0, 0, math.radians(35)), GLASS)
    bpy.ops.object.light_add(type="SPOT", location=(0.4, -0.6, 9))
    sp = bpy.context.active_object
    sp.data.energy = 1500
    sp.data.color = (0.62, 0.52, 1.0)
    sp.data.spot_size = math.radians(55)
    sp.data.spot_blend = 0.9
    sp.data.shadow_soft_size = 0.8
    sp.rotation_euler = (Vector((0, 0, 0.3)) - sp.location).to_track_quat("-Z", "Y").to_euler()
    area("blue_kick", (-6, -4, 2.5), (0, 0, 0.4), 900, (0.22, 0.45, 1.0), 4)
    area("violet_edge", (6, -3, 3), (0.5, 0, 0.4), 1300, (0.6, 0.42, 1.0), 3)
    area("back_strip", (0, 6, 4), (0, 0, 0.3), 900, (0.65, 0.55, 1.0), 7, "RECTANGLE", 1.0)
    area("top_soft", (0, -1.5, 9), (0, 0, 0.3), 300, (0.8, 0.85, 1.0), 6, "RECTANGLE", 2)
    camera((0, -13.5, 5.8), (0, 0, 0.3), lens=70, fstop=1.2, focus=14.7)

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
try:
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
except Exception:
    pass
scene.cycles.max_bounces = 14
scene.cycles.transmission_bounces = 12
scene.cycles.glossy_bounces = 6
scene.cycles.caustics_reflective = False
scene.cycles.caustics_refractive = False
scene.cycles.sample_clamp_indirect = 8
scene.render.resolution_x = W0
scene.render.resolution_y = H0
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_depth = "16"
scene.render.filepath = out
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.threads_mode = "AUTO"
bpy.ops.render.render(write_still=True)
print("DONE", out, W0, H0)
