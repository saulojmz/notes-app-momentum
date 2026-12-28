"""Bakes diffuse irradiance/pi (albedo excluded) per light group and atlas -> .cache/room/bake/<group>_<atlas>.npy
Usage: bake.py [samples] [scale] [groups] [atlases]"""
import bpy, sys, os, json, time
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from lib import CACHE, TEX
import lights, export
a = sys.argv[1:]; SPP = int(a[0]) if a else 64; SC = float(a[1]) if len(a) > 1 else .5
GROUPS = a[2].split(',') if len(a) > 2 else ['fire', 'practical', 'fill', 'moon']; AT = a[3].split(',') if len(a) > 3 else ['A', 'B']
bpy.ops.wm.open_mainfile(filepath=f'{CACHE}/room.blend'); sc = bpy.context.scene; meta = json.loads(sc['meta']); os.makedirs(f'{CACHE}/bake', exist_ok=True)
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = SPP; cy.use_adaptive_sampling = False; cy.max_bounces = 7; cy.diffuse_bounces = 7; cy.transparent_max_bounces = 8; cy.sample_clamp_indirect = 6; cy.sample_clamp_direct = 0; cy.use_light_tree = True; cy.pixel_filter_type = 'BOX'
sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('THREADS', 4))
if not sc.world: sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0

imgs = {}
def bake_mat(name, atlas):
    """Pure diffuse stand-in so metals still receive a lightmap (used for specular occlusion) and noise stays low."""
    k = f'bk_{name}_{atlas}'
    m = bpy.data.materials.new(k); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); d = N.new('ShaderNodeBsdfDiffuse'); o = N.new('ShaderNodeOutputMaterial'); out = d.outputs[0]
    c = N.new('ShaderNodeVertexColor'); c.layer_name = 'tint'
    if name in ('brass', 'iron', 'tea'): L.new(c.outputs[0], d.inputs[0])
    else:
        u = N.new('ShaderNodeUVMap'); u.uv_map = 'UVMap'; t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{TEX}/{name}_a.webp', check_existing=True); L.new(u.outputs[0], t.inputs[0]); mx = N.new('ShaderNodeVectorMath'); mx.operation = 'MULTIPLY'; L.new(t.outputs[0], mx.inputs[0]); L.new(c.outputs[0], mx.inputs[1]); L.new(mx.outputs[0], d.inputs[0])
        if meta['props'].get(name, {}).get('alpha'):
            tr = N.new('ShaderNodeBsdfTransparent'); ms = N.new('ShaderNodeMixShader'); L.new(t.outputs[1], ms.inputs[0]); L.new(tr.outputs[0], ms.inputs[1]); L.new(out, ms.inputs[2]); out = ms.outputs[0]
    L.new(out, o.inputs[0]); b = N.new('ShaderNodeTexImage'); b.image = imgs[atlas]; b.name = 'BAKE'; N.active = b; return m

objs = {}
for at in ('A', 'B'):
    S = int(export.SIZE[at] * SC * (.75 if at == 'B' and SC == 1 else 1)); imgs[at] = bpy.data.images.new('lm' + at, S, S, alpha=True, float_buffer=True)
    group = [o for o in bpy.data.objects if o.get('atlas') == at]; mm = {}
    for o in group:
        n = o['mat']; mm.setdefault(n, None); mm[n] = mm[n] or bake_mat(n, at); o.data.materials[0] = mm[n]
    bpy.ops.object.select_all(action='DESELECT')
    for o in group: o.select_set(True)
    bpy.context.view_layer.objects.active = group[0]; bpy.ops.object.join(); objs[at] = group[0]
    me = group[0].data; me.uv_layers.active = me.uv_layers['lm']; me.uv_layers['lm'].active_render = True
for o in [o for o in bpy.data.objects if o.get('atlas') == 'G']: bpy.data.objects.remove(o, do_unlink=True)

for g in GROUPS:
    L = lights.make(g, meta)
    for at in AT:
        t0 = time.time(); im = imgs[at]; im.pixels.foreach_set(np.zeros(im.size[0] * im.size[1] * 4, np.float32)); im.update()
        bpy.ops.object.select_all(action='DESELECT'); objs[at].select_set(True); bpy.context.view_layer.objects.active = objs[at]
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=True, target='IMAGE_TEXTURES', uv_layer='lm')
        p = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(p); p = p.reshape(im.size[1], im.size[0], 4)[::-1]
        np.save(f'{CACHE}/bake/{g}_{at}.npy', p); print(f'BAKED {g} {at} {time.time() - t0:.0f}s cover {(p[..., 3] > 0).mean():.2f} mean {p[..., :3][p[..., 3] > 0].mean(0)}', flush=True)
    for o in L: bpy.data.objects.remove(o, do_unlink=True)
