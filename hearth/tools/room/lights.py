"""Light rigs shared by the bake and the reference renders. Each group is baked alone, then mixed in lightmaps.py."""
import bpy, math, json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import b, noise, Vector, Matrix, A2B
FIRE = (1.0, .46, .155)      # ~2000 K relative to a ~3300 K white point
CANDLE = (1.0, .52, .20); LAMP = (1.0, .55, .23); PICT = (1.0, .64, .34); MOON = (.30, .50, 1.0)

def emat(name, col, s):
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree.nodes; N.clear(); e = N.new('ShaderNodeEmission'); o = N.new('ShaderNodeOutputMaterial'); m.node_tree.links.new(e.outputs[0], o.inputs[0])
    e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = s; return m
def dmat(name, col):
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree.nodes; N.clear(); e = N.new('ShaderNodeBsdfDiffuse'); o = N.new('ShaderNodeOutputMaterial'); m.node_tree.links.new(e.outputs[0], o.inputs[0]); e.inputs[0].default_value = (*col, 1); return m
def mesh(name, vs, fs, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([b(v) for v in vs], [], fs); me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def fire():
    out = []; fm = emat('flame', FIRE, 9.0)
    for k, (x, y, z, r, h) in enumerate(((-.75, .235, .15, .085, .40), (-.90, .235, .17, .065, .27), (-.60, .235, .16, .07, .30), (-1.0, .225, .19, .045, .15), (-.49, .225, .18, .045, .17))):
        vs, fs, n, m = [], [], 12, 9
        for j in range(m + 1):
            t = j / m; rr = r * (math.sin(math.pi * min(t * 1.35 + .12, 1)) ** .8 if t < .65 else (1 - t) / .35 * .5 + .02) ; rr = r * max(.03, math.sin(math.pi * (.16 + .84 * t) ** .75)) 
            for i in range(n): a = 2 * math.pi * i / n; vs.append((x + rr * math.cos(a) + .02 * math.sin(t * 5 + k * 2), y + h * t, z + rr * .7 * math.sin(a) + .012 * math.sin(t * 4 + k)))
        for j in range(m):
            for i in range(n): p, q = j * n + i, j * n + (i + 1) % n; fs.append((p, p + n, q + n, q))
        out.append(mesh('flame', vs, fs, fm))
    em = emat('embers', (1, .22, .03), 1.6); out.append(mesh('embers', [(-1.0, .150, .06), (-.5, .150, .06), (-.5, .150, .27), (-1.0, .150, .27)], [(0, 3, 2, 1)], em))
    dk = dmat('logs', (.03, .025, .022))
    def cyl(p, q, r, n=12):
        p, q = Vector(p), Vector(q); d = (q - p).normalized(); s = d.cross(Vector((0, 1, 0.01))).normalized(); u = s.cross(d); vs = [tuple(c + (s * math.cos(2 * math.pi * i / n) + u * math.sin(2 * math.pi * i / n)) * r) for c in (p, q) for i in range(n)]
        fs = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))]; out.append(mesh('log', vs, fs, dk))
    cyl((-1.03, .262, .255), (-.47, .258, .235), .042); cyl((-1.0, .262, .07), (-.50, .262, .085), .045); cyl((-.96, .330, .20), (-.58, .345, .11), .036)
    for i in range(6): x = -1.02 + .54 * i / 5; cyl((x, .208, .04), (x, .208, .30), .008, 6)
    cyl((-1.05, .208, .30), (-.45, .208, .30), .010, 6); cyl((-1.05, .208, .05), (-.45, .208, .05), .010, 6)
    for x in (-1.03, -.47):
        cyl((x, .12, .30), (x, .30, .30), .010, 6); cyl((x, .12, .05), (x, .21, .05), .010, 6)
    # Flames roll forward out of a real firebox; this soft source stands in for that and rakes the stone, mantel and rug.
    out.append(light('POINT', 'spill', (-.75, .62, .86), FIRE, 1.7, shadow_soft_size=.16))
    return out

def light(kind, name, pos, col, w, **k):
    l = bpy.data.lights.new(name, kind); l.color = col; l.energy = w
    for a, v in k.items():
        if a != 'dir': setattr(l, a, v)
    o = bpy.data.objects.new(name, l); o.location = b(pos); bpy.context.scene.collection.objects.link(o)
    if 'dir' in k: o.rotation_euler = b(k['dir']).to_track_quat('-Z', 'Y').to_euler()
    return o
def practical(meta):
    out = []
    for w in meta['wicks']:
        lamp = w == meta['lamp']; out.append(light('POINT', 'wick', (w[0], w[1] + .022, w[2]), LAMP if lamp else CANDLE, 13.0 if lamp else 1.35, shadow_soft_size=.02 if lamp else .010))
    out.append(light('AREA', 'picture', (1.35, 2.358, .56), PICT, 8.5, dir=(0, -1, -.30), shape='RECTANGLE', size=.50, size_y=.03))
    for y, w in ((1.271, 1.3), (1.641, 1.6), (2.011, 1.5), (2.381, .5)): out.append(light('AREA', 'bay', (1.35, y, .318), PICT, w, dir=(0, -.75, -.66), shape='RECTANGLE', size=1.70, size_y=.022))
    return out
def fill():
    # lamps the camera never sees, behind and beside the reader's own chair
    return [light('POINT', 'standing', (2.75, 1.62, 3.5), (1.0, .62, .33), 26, shadow_soft_size=.14), light('POINT', 'standing2', (-2.6, 1.5, 4.3), (1.0, .62, .33), 17, shadow_soft_size=.14),
            light('AREA', 'fill', (.0, 2.44, 3.0), (1.0, .70, .45), 7.0, dir=(0, -1, -.45), shape='RECTANGLE', size=4.5, size_y=1.6)]
def make(g, meta): return dict(fire=fire, moon=moon, fill=fill, practical=lambda: practical(meta))[g]()
def moon():
    return [light('SUN', 'moon', (-2.4, 3, -3), MOON, .85, dir=(.52, -1.0, .95), angle=math.radians(2.5)), light('AREA', 'sky', (-2.45, 1.62, -.34), (.28, .46, 1.0), 5.5, dir=(.10, -.12, 1), shape='RECTANGLE', size=.98, size_y=1.28)]
