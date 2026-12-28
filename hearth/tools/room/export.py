"""Lightmap atlas packing, Blender materials, .blend save and a compact quantized GLB writer."""
import bpy, json, math, struct, os
import numpy as np
from lib import H, TEX, CACHE, B2A
SIZE = {'A': 2048, 'B': 2048}
PAD = 2
POS_SCALE = 5.5   # int16 positions span +-5.5 m, 0.17 mm steps

def skyline(rects, S):
    """rects [(w,h)] in px, bottom-left skyline. Returns positions or None."""
    order = sorted(range(len(rects)), key=lambda i: (-rects[i][1], -rects[i][0])); sky = [[0, 0, S]]; pos = [None] * len(rects)
    for i in order:
        w, h = rects[i]; best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > S: break
            y = 0; q = k; rem = w
            while rem > 0: y = max(y, sky[q][1]); rem -= sky[q][2]; q += 1
            if y + h <= S and (best is None or (y, x) < best[:2]): best = (y, x, k)
        if best is None: return None
        y, x, k = best; pos[i] = (x, y); new = [x, y + h, w]; q = k; end = x + w
        while q < len(sky) and sky[q][0] < end:
            if sky[q][0] + sky[q][2] > end: sky[q] = [end, sky[q][1], sky[q][0] + sky[q][2] - end]; break
            sky.pop(q)
        else: pass
        sky.insert(k, new); m = 0
        while m < len(sky) - 1:
            if sky[m][1] == sky[m + 1][1]: sky[m][2] += sky[m + 1][2]; sky.pop(m + 1)
            else: m += 1
    return pos

def pack(parts, atlas):
    S = SIZE[atlas]; data = []; charts = {}
    for oi, o in enumerate(parts):
        me = o.data; uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['lm'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2).astype(np.float64) * o['w']
        ch = np.empty(len(me.polygons), np.int32); me.attributes['chart'].data.foreach_get('value', ch); tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot)
        lc = np.repeat(ch, tot); data.append((o, uv, lc))
        for k in np.unique(lc):
            u = uv[lc == k]; a, c = u.min(0), u.max(0)
            if k in charts: charts[k] = (np.minimum(charts[k][0], a), np.maximum(charts[k][1], c))
            else: charts[k] = (a, c)
    keys = list(charts); dim = np.array([charts[k][1] - charts[k][0] for k in keys]); rot = dim[:, 0] < dim[:, 1]; d2 = np.where(rot[:, None], dim[:, ::-1], dim)
    lo, hi, best = 20., 600., None
    for _ in range(12):
        s = (lo + hi) / 2; px = np.ceil(d2 * s).astype(int) + 1 + 2 * PAD
        p = skyline([tuple(map(int, r)) for r in px], S) if (px.prod(1).sum() < S * S and px.max() <= S) else None
        if p: best = (s, p); lo = s
        else: hi = s
        if hi / lo < 1.01: break
    s, p = best; idx = {k: i for i, k in enumerate(keys)}
    print(f'atlas {atlas}: {len(keys)} charts, {s:.0f} px/m, fill {(d2 * s).prod(1).sum() / S / S:.2f}')
    off = np.array(p, float) + PAD + .5; mn = np.array([charts[k][0] for k in keys])
    look = np.full(max(keys) + 2, -1, int)
    for k, i in idx.items(): look[k] = i
    for o, uv, lc in data:
        i = look[lc]; q = (uv - mn[i]) * s; q = np.where(rot[i][:, None], q[:, ::-1], q); q = (q + off[i]) / S
        o.data.uv_layers['lm'].data.foreach_set('uv', q.astype(np.float32).ravel())

PROPS = {}
def blender_material(name):
    if name in bpy.data.materials: return bpy.data.materials[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; bs = N['Principled BSDF']
    if name == 'vintage_oil_lamp_glass': bs.inputs['Transmission Weight'].default_value = 1; bs.inputs['Roughness'].default_value = .03; return m
    col = N.new('ShaderNodeVertexColor'); col.layer_name = 'tint'; mix = N.new('ShaderNodeVectorMath'); mix.operation = 'MULTIPLY'; metal = PROPS.get(name, {}).get('metal', 0); rough = .5
    if name in ('brass', 'iron', 'tea'): bs.inputs['Roughness'].default_value = dict(brass=.28, iron=.5, tea=.08)[name]; bs.inputs['Metallic'].default_value = name != 'tea'; L.new(col.outputs[0], bs.inputs['Base Color']); return m
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    def img(suf, data):
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{TEX}/{name}_{suf}.webp', check_existing=True); t.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; L.new(uv.outputs[0], t.inputs[0]); return t
    a = img('a', False); L.new(a.outputs[0], mix.inputs[0]); L.new(col.outputs[0], mix.inputs[1]); L.new(mix.outputs[0], bs.inputs['Base Color'])
    if PROPS.get(name, {}).get('alpha'): L.new(a.outputs[1], bs.inputs['Alpha'])
    n = img('n', True); sep = N.new('ShaderNodeSeparateColor'); L.new(n.outputs[0], sep.inputs[0]); L.new(sep.outputs[2], bs.inputs['Roughness'])
    comb = N.new('ShaderNodeCombineColor'); L.new(sep.outputs[0], comb.inputs[0]); L.new(sep.outputs[1], comb.inputs[1]); comb.inputs[2].default_value = 1
    nm = N.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; L.new(comb.outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], bs.inputs['Normal']); bs.inputs['Metallic'].default_value = metal
    if PROPS.get(name, {}).get('metalTex'): L.new(img('m', True).outputs[0], bs.inputs['Metallic'])
    return m

def write_glb(parts, meta, path):
    bins = []; views = []; acc = []; meshes = []; nodes = []; mats = []; off = 0; stats = {}
    def add(arr, comp, typ, target, norm=False, mm=False):
        nonlocal off
        raw = arr.tobytes(); raw += b'\0' * (-len(raw) % 4); v = dict(buffer=0, byteOffset=off, byteLength=len(raw), target=target)
        if target == 34962: v['byteStride'] = arr.strides[0]
        views.append(v); bins.append(raw); off += len(raw); a = dict(bufferView=len(views) - 1, componentType=comp, count=len(arr), type=typ)
        if norm: a['normalized'] = True
        if mm: a['min'] = arr[:, :3].min(0).tolist(); a['max'] = arr[:, :3].max(0).tolist()
        acc.append(a); return len(acc) - 1
    groups = {}
    for o in parts: groups.setdefault((o['mat'], o['atlas']), []).append(o)
    for (mat, atlas), objs in sorted(groups.items()):
        V = []
        for o in objs:
            me = o.data; me.calc_loop_triangles(); nl = len(me.loops)
            li = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', li); vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
            co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
            no = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3)
            u0 = np.empty(nl * 2, np.float32); me.uv_layers['UVMap'].data.foreach_get('uv', u0); u1 = np.empty(nl * 2, np.float32); me.uv_layers['lm'].data.foreach_get('uv', u1)
            c = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['tint'].data.foreach_get('color', c); c = c.reshape(-1, 4)
            u0 = u0.reshape(-1, 2).copy()
            if o.get('world') is None: u0 -= np.floor(u0.min(0))
            u0[:, 1] = 1 - u0[:, 1]; u1 = u1.reshape(-1, 2); u1[:, 1] = 1 - u1[:, 1]
            A = np.concatenate([co[vi][:, [0, 2, 1]] * (1, 1, -1), no[:, [0, 2, 1]] * (1, 1, -1), u0, u1, c[vi][:, :3]], 1)
            V.append(A[li])
        A = np.concatenate(V)
        pos = A[:, :3].astype(np.float32)
        nq = np.round(A[:, 3:6] / np.maximum(np.linalg.norm(A[:, 3:6], axis=1, keepdims=True), 1e-6) * 127).astype(np.int8)
        lm = np.round(np.clip(A[:, 8:10], 0, 1) * 65535).astype(np.uint16); tint = np.round(np.sqrt(np.clip(A[:, 10:13] / 2, 0, 1)) * 255).astype(np.uint8); uv = np.round(A[:, 6:8] * 8192) / 8192
        key = np.concatenate([np.round(pos * 20000).astype(np.int64), nq, np.round(uv * 8192).astype(np.int64), lm, tint], 1); key = np.ascontiguousarray(key).view(np.dtype((np.void, key.dtype.itemsize * key.shape[1]))).ravel()
        _, first, inv = np.unique(key, return_index=True, return_inverse=True)
        # keep original order for vertex-cache locality
        rank = np.argsort(first); remap = np.empty_like(rank); remap[rank] = np.arange(len(rank)); idx = remap[inv.ravel()]; first = first[rank]
        t = idx.reshape(-1, 3); t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]; idx = t.ravel(); nv = len(first)
        pq = np.concatenate([np.round(pos[first] / POS_SCALE * 32767).astype(np.int16), np.zeros((nv, 1), np.int16)], 1)
        at = dict(POSITION=add(pq, 5122, 'VEC3', 34962, True, mm=True), NORMAL=add(np.concatenate([nq[first], np.zeros((nv, 1), np.int8)], 1), 5120, 'VEC3', 34962, True),
                  TEXCOORD_0=add(uv[first].astype(np.float32), 5126, 'VEC2', 34962), TEXCOORD_1=add(lm[first], 5123, 'VEC2', 34962, True), COLOR_0=add(np.concatenate([tint[first], np.full((nv, 1), 255, np.uint8)], 1), 5121, 'VEC4', 34962, True))
        ia = add(idx.astype(np.uint16 if nv < 65535 else np.uint32), 5123 if nv < 65535 else 5125, 'SCALAR', 34963)
        mats.append(dict(name=mat)); meshes.append(dict(name=f'{mat}|{atlas}', primitives=[dict(attributes=at, indices=ia, material=len(mats) - 1)])); nodes.append(dict(name=f'{mat}|{atlas}', scale=[POS_SCALE] * 3, mesh=len(meshes) - 1)); stats[f'{mat}|{atlas}'] = (len(idx) // 3, nv)
    js = dict(asset=dict(version='2.0', generator='hearth room'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=list(range(len(nodes))), extras=meta)], nodes=nodes, meshes=meshes, materials=mats, accessors=acc, bufferViews=views, buffers=[dict(byteLength=off)])
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); B = b''.join(bins)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(B), 0x004E4942) + B)
    for k, v in sorted(stats.items(), key=lambda x: -x[1][0]): print(f'  {k:40s}{v[0]:8d} tris{v[1]:8d} verts')
    print('total', sum(v[0] for v in stats.values()), 'tris', len(stats), 'meshes', os.path.getsize(path) / 1e6, 'MB')

def finish(parts, meta):
    os.makedirs(f'{CACHE}/stage', exist_ok=True)  # published together with matching lightmaps by lightmaps.py
    PROPS.update(json.load(open(f'{CACHE}/props.json'))); meta['props'] = {o['mat']: PROPS[o['mat']] for o in parts if o['mat'] in PROPS}
    for a in SIZE: pack([o for o in parts if o['atlas'] == a], a)
    for o in parts:
        o.data.materials.clear(); o.data.materials.append(blender_material(o['mat']))
        for p in o.data.polygons: p.material_index = 0
    write_glb(parts, {k: v for k, v in meta.items() if k != 'flip'}, f'{CACHE}/stage/room.glb')
    bpy.context.scene['meta'] = json.dumps(meta); bpy.ops.wm.save_as_mainfile(filepath=f'{CACHE}/room.blend', check_existing=False)
