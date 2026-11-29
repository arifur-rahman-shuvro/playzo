"""Mini Ping Pong hall: bakes Cycles lighting into one 2K lightmap (colour x light x shadow, incl. the table's
shadow on the floor) and renders a 512x256 equirect HDR for image-based lighting.

Usage: python3 scripts/blender/pingpong_hall.py <out_dir>   (writes models/hall.glb, tex/hall-bake.webp, env/hall-512.hdr)
Hall: x +-6 m, z +-9 m, height 5.5 m. Table centred at origin. Blender (x,y,z) -> gltf (x,z,-y).
"""
import math, sys
from pathlib import Path
import bpy
import bmesh  # noqa: E402

out = Path(sys.argv[1]); (out / "models").mkdir(parents=True, exist_ok=True); (out / "tex").mkdir(exist_ok=True); (out / "env").mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.use_denoising = True
sc.view_settings.view_transform = "Standard"

HX, HY, HZ = 6.0, 9.0, 5.5  # blender: Y is hall length


def mat(name, rgb, rough=0.6, emit=None, strength=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


def add(name, verts, faces, m):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.data.materials.append(m)
    return o


def box_mesh(name, cx, cy, cz, sx, sy, sz, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz)); o = bpy.context.active_object
    o.name = name; o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m); return o


floor_m = mat("floor", (0.055, 0.12, 0.17), 0.35)
wall_m = mat("wall", (0.07, 0.075, 0.09), 0.9)
ceil_m = mat("ceil", (0.05, 0.05, 0.06), 0.9)
board_m = mat("board", (0.04, 0.10, 0.45), 0.5)
board2_m = mat("board2", (0.55, 0.55, 0.60), 0.5)
light_m = mat("lamp", (1, 1, 1), 0.5, emit=(1, 0.96, 0.9), strength=18.0)

# shell: floor, ceiling, 4 walls (inward-facing quads)
hall = []
hall.append(add("floor", [(-HX, -HY, 0), (HX, -HY, 0), (HX, HY, 0), (-HX, HY, 0)], [(0, 1, 2, 3)], floor_m))
hall.append(add("ceiling", [(-HX, -HY, HZ), (-HX, HY, HZ), (HX, HY, HZ), (HX, -HY, HZ)], [(0, 1, 2, 3)], ceil_m))
hall.append(add("wall_n", [(-HX, HY, 0), (HX, HY, 0), (HX, HY, HZ), (-HX, HY, HZ)], [(0, 3, 2, 1)], wall_m))
hall.append(add("wall_s", [(-HX, -HY, 0), (-HX, -HY, HZ), (HX, -HY, HZ), (HX, -HY, 0)], [(0, 3, 2, 1)], wall_m))
hall.append(add("wall_e", [(HX, -HY, 0), (HX, -HY, HZ), (HX, HY, HZ), (HX, HY, 0)], [(0, 1, 2, 3)], wall_m))
hall.append(add("wall_w", [(-HX, -HY, 0), (-HX, HY, 0), (-HX, HY, HZ), (-HX, -HY, HZ)], [(0, 1, 2, 3)], wall_m))
# subdivide so lighting resolves
for o in hall:
    bpy.context.view_layer.objects.active = o; o.select_set(True)
# sponsor-free barrier boards around the play area (4.0 x 6.5 m rect), 0.75 m high
BX, BY = 2.7, 4.2
for i, (cx, cy, sx, sy, mm) in enumerate([
    (0, BY, 2 * BX + 0.04, 0.04, board_m), (0, -BY, 2 * BX + 0.04, 0.04, board_m),
    (BX, 0, 0.04, 2 * BY, board2_m), (-BX, 0, 0.04, 2 * BY, board2_m)]):
    hall.append(box_mesh(f"board_{i}", cx, cy, 0.375, sx, sy, 0.75, mm))
# ceiling light strips (emissive) -- 3 rows x 3 strips
for r, x in enumerate((-3, 0, 3)):
    for c, y in enumerate((-5.5, 0, 5.5)):
        hall.append(box_mesh(f"lamp_{r}_{c}", x, y, HZ - 0.06, 0.5, 3.2, 0.06, light_m))
# real area lights below the strips give the actual illumination + soft shadows
for x in (-3, 0, 3):
    for y in (-5.5, 0, 5.5):
        ld = bpy.data.lights.new(f"a{x}{y}", "AREA"); ld.shape = "RECTANGLE"; ld.size = 0.5; ld.size_y = 3.2
        ld.energy = 110; ld.color = (1.0, 0.96, 0.9)
        lo = bpy.data.objects.new(f"area{x}{y}", ld); lo.location = (x, y, HZ - 0.1); bpy.context.collection.objects.link(lo)
# soft cool fill
sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.03, 0.05, 1)

# table proxy (bake-only shadow caster)
tbl = []
tm = mat("t", (0.06, 0.25, 0.45), 0.5)
tbl.append(box_mesh("tp_top", 0, 0, 0.745, 1.525, 2.74, 0.03, tm))
for sx in (1, -1):
    for sy in (1, -1):
        tbl.append(box_mesh(f"tp_leg{sx}{sy}", sx * 0.65, sy * 1.03, 0.37, 0.06, 0.06, 0.74, tm))
tbl.append(box_mesh("tp_net", 0, 0, 0.84, 1.83, 0.004, 0.15, tm))

# ---- merge hall into a single object, unwrap, bake
bpy.ops.object.select_all(action="DESELECT")
for o in hall: o.select_set(True)
bpy.context.view_layer.objects.active = hall[0]
bpy.ops.object.join()
H = bpy.context.active_object; H.name = "hall"
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
# subdivide big quads a few times for lighting resolution of shading (bake is per-texel; this only helps AO smoothness)
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")
RES = 2048
img = bpy.data.images.new("hall_bake", RES, RES, float_buffer=False)
for m in H.data.materials:
    nt = m.node_tree; n = nt.nodes.new("ShaderNodeTexImage"); n.image = img; nt.nodes.active = n
sc.cycles.samples = 40
sc.cycles.bake_type = "COMBINED"
sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = True
sc.render.bake.margin = 6
bpy.ops.object.select_all(action="DESELECT"); H.select_set(True); bpy.context.view_layer.objects.active = H
print("baking...", flush=True)
bpy.ops.object.bake(type="COMBINED")
img.filepath_raw = str(out / "tex" / "hall-bake.png"); img.file_format = "PNG"; img.save()
print("bake saved", flush=True)

# ---- export hall (geometry + UV only; game uses MeshBasicMaterial with the bake). Lamps are included so they glow.
bpy.ops.object.select_all(action="DESELECT")
for o in list(bpy.data.objects):
    if o.name.startswith("tp_") or o.type == "LIGHT": continue
H.select_set(True); bpy.context.view_layer.objects.active = H
bpy.ops.export_scene.gltf(filepath=str(out / "models" / "hall.glb"), export_format="GLB", use_selection=True,
                          export_materials="NONE", export_yup=True, export_apply=True)

# ---- env HDR from the table centre (equirect)
cam = bpy.data.cameras.new("pano"); cam.type = "PANO"
try:
    cam.panorama_type = "EQUIRECTANGULAR"
except Exception:
    cam.cycles.panorama_type = "EQUIRECTANGULAR"
co = bpy.data.objects.new("pano", cam); co.location = (0, 0, 1.2); co.rotation_euler = (math.radians(90), 0, 0)
bpy.context.collection.objects.link(co); sc.camera = co
# render with the *lit* scene: restore the baked materials' real shading by turning the hall into the lit scene (no table)
for o in tbl: bpy.data.objects.remove(o, do_unlink=True)
sc.render.resolution_x, sc.render.resolution_y = 512, 256
sc.cycles.samples = 48
sc.render.image_settings.file_format = "HDR"
sc.render.filepath = str(out / "env" / "hall-512.hdr")
bpy.ops.render.render(write_still=True)
print("env saved", flush=True)
