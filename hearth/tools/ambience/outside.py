"""Path-traces the moonlit garden seen through the window, from the home camera, as two layers (far view, near fir with alpha)
and writes public/assets/ambience/outside.webp + firs.webp. Usage: python outside.py [percent] [samples]"""
import bpy, math, os, sys, random
import numpy as np
from mathutils import Vector, noise
from PIL import Image
H = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); C = f'{H}/.cache/ambience'; OUT = f'{H}/public/assets/ambience'; os.makedirs(OUT, exist_ok=True)
PCT, SPP = int(sys.argv[1]) if len(sys.argv) > 1 else 100, int(sys.argv[2]) if len(sys.argv) > 2 else 128
rng = random.Random(4)
# frustum in tangents from the eye; must match EYE/TAN in src/ambience/outside.ts
EYE = (.35, 1.38, 4.35); TX, TY = (-.80, -.40), (-.15, .30); W, HT = 1024, 1152
b = lambda x, y, z: Vector((x, -z, y))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene

def ground_y(x, z):
    d = -z; h = -.55 + 2.5 * (1 - math.exp(-((d / 34) ** 1.6))) + max(0, d - 34) * .055
    n = noise.noise((x * .13, z * .09, 3)) * .55 + noise.noise((x * .4, z * .3, 9)) * .16 + noise.noise((x * 1.3, z * 1.1, 5)) * .035
    return h + n * min(1, d / 10)

def fogged(nt, shader, k):
    N, L = nt.nodes, nt.links; cam = N.new('ShaderNodeCameraData'); m = N.new('ShaderNodeMath'); m.operation = 'DIVIDE'; m.inputs[1].default_value = -k
    e = N.new('ShaderNodeMath'); e.operation = 'EXPONENT'; L.new(cam.outputs['View Distance'], m.inputs[0]); L.new(m.outputs[0], e.inputs[0])
    em = N.new('ShaderNodeEmission'); em.inputs[0].default_value = (.021, .041, .092, 1); mix = N.new('ShaderNodeMixShader')
    L.new(e.outputs[0], mix.inputs[0]); L.new(em.outputs[0], mix.inputs[1]); L.new(shader, mix.inputs[2])
    # only what the eye sees is hazy; the haze must not light the scene
    lp = N.new('ShaderNodeLightPath'); mx = N.new('ShaderNodeMixShader'); L.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); L.new(shader, mx.inputs[1]); L.new(mix.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], N['Material Output'].inputs[0])

def snow_bsdf(nt):
    s = nt.nodes.new('ShaderNodeBsdfPrincipled'); s.inputs['Base Color'].default_value = (.86, .88, .92, 1); s.inputs['Roughness'].default_value = .85; return s

def mat(name, color, k=92, snow=0.0, thr=.35):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*color, 1); p.inputs['Roughness'].default_value = .9
    out = p.outputs[0]
    if snow: out = snowed(nt, out, thr, snow)
    fogged(nt, out, k); return m

def snowed(nt, shader, thr, amount):
    N, L = nt.nodes, nt.links; g = N.new('ShaderNodeNewGeometry'); x = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Normal'], x.inputs[0])
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 2.6; L.new(g.outputs['Position'], n.inputs[0])
    a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; L.new(n.outputs[0], a.inputs[0]); a.inputs[1].default_value = 1.1; a.inputs[2].default_value = -.55
    ad = N.new('ShaderNodeMath'); ad.operation = 'ADD'; L.new(x.outputs[2], ad.inputs[0]); L.new(a.outputs[0], ad.inputs[1])
    r = N.new('ShaderNodeMapRange'); r.inputs[1].default_value = thr; r.inputs[2].default_value = thr + .22; r.inputs[4].default_value = amount; L.new(ad.outputs[0], r.inputs[0])
    mix = N.new('ShaderNodeMixShader'); L.new(r.outputs[0], mix.inputs[0]); L.new(shader, mix.inputs[1]); L.new(snow_bsdf(nt).outputs[0], mix.inputs[2]); return mix.outputs[0]

# ---------- ground ----------
def terrain():
    nx, nz = 260, 300; v, f = [], []
    for j in range(nz + 1):
        z = -1.2 - 130 * (j / nz) ** 2.0
        for i in range(nx + 1): x = (i / nx - .5) * (30 - z * 1.7) + z * .55; v.append(b(x, ground_y(x, z), z))
    for j in range(nz):
        for i in range(nx): a = j * (nx + 1) + i; f.append((a, a + 1, a + nx + 2, a + nx + 1))
    me = bpy.data.meshes.new('ground'); me.from_pydata(v, [], f); me.shade_smooth(); o = bpy.data.objects.new('ground', me); sc.collection.objects.link(o); o.data.materials.append(mat('snow', (.86, .88, .93), 92)); return o
terrain()

# ---------- firs ----------
bpy.ops.import_scene.gltf(filepath=f'{C}/src/fir.gltf'); FIRS = [o for o in bpy.context.selected_objects if o.type == 'MESH']
for m in {s.material for o in FIRS for s in o.material_slots}:
    nt = m.node_tree; out = nt.nodes['Material Output']; src = out.inputs[0].links[0].from_socket; m.blend_method = 'HASHED' if hasattr(m, 'blend_method') else None
    p = nt.nodes['Principled BSDF']
    if not p.inputs['Alpha'].is_linked:
        im = [n for n in nt.nodes if n.type == 'TEX_IMAGE' and 'diff' in n.image.name]
    twig = 'twigs' in m.name
    fogged(nt, snowed(nt, src, -.02 if twig else .25, .97), 92)
for o in FIRS: o.hide_render = True
def fir(i, x, z, h, rot, near=False):
    s = FIRS[i % 3]; o = bpy.data.objects.new('fir', s.data); sc.collection.objects.link(o); k = h / s.dimensions.z
    o.rotation_mode = 'XYZ'; o.matrix_world = s.matrix_world; o.location = b(x, ground_y(x, z) - .1, z); o.rotation_euler = (*s.rotation_euler[:2], rot) if s.rotation_mode != 'QUATERNION' else (0, 0, rot)
    o.scale = (k, k, k); o['near'] = near; return o
at = lambda tx, z: EYE[0] + tx * (EYE[2] - z)
NEAR = [fir(0, at(-.792, -7.5), -7.5, 7.6, .6, True), fir(1, at(-.812, -7.9), -7.9, 7.2, 2.6, True), fir(2, at(-.475, -9.5), -9.5, 4.0, 2.1, True), fir(1, at(-.455, -9.9), -9.9, 4.6, .4, True)]
for i, (tx, z, h) in enumerate([(-.722, -17, 7.6), (-.703, -23, 6.0), (-.775, -16, 8.4), (-.503, -20, 8.2), (-.500, -17, 5.6), (-.470, -22, 9.6), (-.430, -18, 9)]): fir(i, at(tx, z), z, h, i * 1.7); fir(i + 1, at(tx + .004, z - .5), z - .5, h * .93, i * 1.7 + 2)
for i in range(120):
    z = -44 - rng.random() ** 1.3 * 42; tx = rng.uniform(-.88, -.32)
    if abs(tx + .634) < .036 and z > -66: continue
    fir(i, at(tx, z), z, rng.uniform(8, 13), rng.uniform(0, 6.28))

# ---------- cottage ----------
CZ = -46; CX = at(-.636, CZ); CY = ground_y(CX, CZ) - .15
def solid(name, verts, faces, m):
    me = bpy.data.meshes.new(name); me.from_pydata([b(*v) for v in verts], [], faces); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(m)
    import bmesh; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); return o
def bx(name, lo, hi, m):
    (x0, y0, z0), (x1, y1, z1) = lo, hi; return solid(name, [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], [(0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)], m)
wall = mat('wall', (.09, .06, .045), 92); roof = mat('roof', (.86, .88, .93), 92); dark = mat('dark', (.03, .025, .02), 92)
w, hh, dp = 2.0, 1.7, 1.7
bx('walls', (CX - w, CY, CZ - dp), (CX + w, CY + hh, CZ + dp), wall)
for z in (CZ - dp, CZ + dp): solid('gable', [(CX - w, CY + hh, z), (CX + w, CY + hh, z), (CX, CY + hh, z), (CX + w, CY + hh + .01, z)], [(0, 1, 3)], wall)
solid('roof', [(CX - w - .3, CY + hh - .1, CZ + dp + .4), (CX + w + .3, CY + hh - .1, CZ + dp + .4), (CX + w + .3, CY + hh + 1.75, CZ), (CX - w - .3, CY + hh + 1.75, CZ), (CX - w - .3, CY + hh - .1, CZ - dp - .4), (CX + w + .3, CY + hh - .1, CZ - dp - .4),
               (CX - w - .3, CY + hh + .12, CZ + dp + .4), (CX + w + .3, CY + hh + .12, CZ + dp + .4), (CX + w + .3, CY + hh + 1.98, CZ), (CX - w - .3, CY + hh + 1.98, CZ)], [(0, 1, 7, 6), (6, 7, 8, 9), (3, 2, 5, 4), (0, 6, 9, 3), (1, 7, 8, 2)], roof)
for x in (CX - w, CX + w): solid('gend', [(x, CY + hh - .1, CZ - dp), (x, CY + hh - .1, CZ + dp), (x, CY + hh + 1.75, CZ)], [(0, 1, 2)], wall)
bx('chimney', (CX + .75, CY + hh + .8, CZ - .25), (CX + 1.2, CY + hh + 2.55, CZ + .25), dark)
glow = bpy.data.materials.new('glow'); glow.use_nodes = True; nt = glow.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (1, .46, .13, 1); e.inputs[1].default_value = 2.4
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o_.inputs[0])
WIN = [(CX - .95, CY + .95), (CX + .55, CY + .95)]
for x, y in WIN:
    bx('win', (x - .30, y - .34, CZ + dp), (x + .30, y + .34, CZ + dp + .02), glow); bx('bar', (x - .03, y - .34, CZ + dp + .02), (x + .03, y + .34, CZ + dp + .05), dark); bx('bar', (x - .3, y - .025, CZ + dp + .02), (x + .3, y + .025, CZ + dp + .05), dark)
    l = bpy.data.lights.new('spill', 'AREA'); l.energy = 55; l.color = (1, .5, .17); l.size = .8; lo = bpy.data.objects.new('spill', l); lo.location = b(x, y, CZ + dp + .12); lo.rotation_euler = (b(0, -.5, 1)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(lo)
bx('door', (CX - .32, CY, CZ + dp), (CX + .02, CY + 1.3, CZ + dp + .02), dark)
for k in range(14):  # fence posts up the slope lead the eye to the house
    t = k / 13; z = -15 - 19 * t; x = at(-.600 - .016 * math.sin(t * 4.2) - .012 * t, z); y = ground_y(x, z); bx('post', (x - .032, y - .2, z - .032), (x + .032, y + .62, z + .032), dark); bx('cap', (x - .045, y + .62, z - .045), (x + .045, y + .68, z + .045), roof)

# ---------- light ----------
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; nt = wd.node_tree; bg = nt.nodes['Background']; tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); rp = nt.nodes.new('ShaderNodeValToRGB')
nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs[2], rp.inputs[0]); nt.links.new(rp.outputs[0], bg.inputs[0])
el = rp.color_ramp.elements; el[0].position = 0; el[0].color = (.034, .061, .125, 1); el[1].position = .5; el[1].color = (.009, .019, .050, 1); m_ = el.new(.16); m_.color = (.024, .045, .098, 1)
bg.inputs[1].default_value = 1.0
sun = bpy.data.lights.new('moon', 'SUN'); sun.energy = .85; sun.color = (.62, .78, 1); sun.angle = .03; so = bpy.data.objects.new('moon', sun); so.rotation_euler = b(1.0, -.72, .35).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(so)

# ---------- camera & render ----------
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; co.location = b(*EYE); co.rotation_euler = (math.pi / 2, 0, 0)
sw, sh = TX[1] - TX[0], TY[1] - TY[0]; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 36; cam.lens = 36 / sh; cam.shift_x = (TX[0] + TX[1]) / 2 / sh; cam.shift_y = (TY[0] + TY[1]) / 2 / sh; cam.clip_end = 400; cam.clip_start = 4
r = sc.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y, r.resolution_percentage = W, HT, PCT; r.threads_mode = 'FIXED'; r.threads = 4
cy = sc.cycles; cy.samples = SPP; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 4; cy.transparent_max_bounces = 24; cy.sample_clamp_indirect = 1
sc.view_settings.view_transform = 'Raw'; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'; r.image_settings.color_mode = 'RGBA'
def shoot(path, near):
    for o in sc.objects:
        if o.type == 'MESH' and o not in FIRS: isn = o in NEAR; o.visible_camera = isn if near else not isn
    r.film_transparent = near; r.filepath = path; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1]; return a
enc = lambda x: np.clip(np.sqrt(np.clip(x / 1.0, 0, 1)), 0, 1)  # gamma 2.0: cheap exact decode in the shader
far = shoot(f'{C}/far.exr', False); near = shoot(f'{C}/near.exr', True)
q8 = lambda a: (np.clip(a + (np.random.default_rng(1).random(a.shape) - .5) / 255, 0, 1) * 255 + .5).astype(np.uint8)
Image.fromarray(q8(enc(far[..., :3]))).save(f'{OUT}/outside.webp', quality=88, method=6)
al = near[..., 3:4]; rgb = np.where(al > 1e-3, near[..., :3], 0)  # stays premultiplied
Image.fromarray(np.concatenate([q8(enc(rgb)), q8(al)], -1), 'RGBA').save(f'{OUT}/firs.webp', quality=86, method=6, alpha_quality=90, exact=True)
print('WIN', [((x - EYE[0]) / (EYE[2] - CZ - 1.6), (y - EYE[1]) / (EYE[2] - CZ - 1.6)) for x, y in WIN])
comp = far[..., :3] * (1 - al) + near[..., :3]; Image.fromarray((np.clip(comp * 4, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f'{C}/preview.png')
