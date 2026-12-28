"""Cloth-simulates a wool throw over the armchair's back; result cached in chair-local Blender space."""
import bpy, os, sys, math
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from lib import SRC, CACHE
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{SRC}/ArmChair_01/ArmChair_01.gltf')
ch = next(o for o in bpy.data.objects if o.type == 'MESH'); bpy.context.view_layer.objects.active = ch; ch.select_set(True); bpy.ops.object.transform_apply()
m = ch.modifiers.new('c', 'COLLISION'); ch.collision.thickness_outer = .008; ch.collision.cloth_friction = 40; ch.collision.use_culling = False
NX, NY, W, L = 44, 104, .62, 1.46; vs, fs, uv = [], [], []
a = math.radians(9); cx, cy = .10, .30
for j in range(NY + 1):
    for i in range(NX + 1):
        x, y = (i / NX - .5) * W, (j / NY - .5) * L
        vs.append((cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a), 1.13 + .03 * math.sin(x * 14 + y * 2) + .004 * math.sin(y * 31)))
for j in range(NY):
    for i in range(NX): k = j * (NX + 1) + i; fs.append((k, k + 1, k + NX + 2, k + NX + 1))
me = bpy.data.meshes.new('throw'); me.from_pydata(vs, [], fs); o = bpy.data.objects.new('throw', me); bpy.context.scene.collection.objects.link(o)
c = o.modifiers.new('cl', 'CLOTH'); s = c.settings; s.quality = 10; s.mass = .35; s.tension_stiffness = s.compression_stiffness = 14; s.shear_stiffness = 4; s.bending_stiffness = .35; s.tension_damping = s.compression_damping = 8; s.air_damping = 2.5
k = c.collision_settings; k.distance_min = .006; k.collision_quality = 5; k.use_self_collision = True; k.self_distance_min = .006; k.friction = 40
sc = bpy.context.scene; sc.frame_end = 130; c.point_cache.frame_end = 130
for f in range(1, 131): sc.frame_set(f)
e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; co = np.array([v.co for v in e.vertices]); print('throw z', co[:, 2].min(), co[:, 2].max(), 'y', co[:, 1].min(), co[:, 1].max())
np.savez(f'{CACHE}/throw.npz', co=co, nx=NX, ny=NY, w=W, l=L)
