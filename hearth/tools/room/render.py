"""Cycles reference render. render.py <view> <out.png> [samples] [w] [h] ; env GROUPS=fire,practical,moon"""
import bpy, sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from lib import CACHE, b, Vector
import lights
V = dict(home=((.30, 1.42, 4.75), (.02, 1.0, 0)), shelf=((1.35, 1.55, 1.75), (1.35, 1.5, .2)), hearth=((-.55, .85, 2.25), (-.75, .68, 0)), chair=((-.2, 1.3, 3.0), (-1.5, .55, 1.2)), window=((-1.0, 1.4, 2.4), (-2.5, 1.45, 0)), table=((.75, .95, 2.1), (1.45, .55, .7)), mantel=((-.55, 1.65, 2.0), (-.7, 1.55, 0)), above=((.2, 2.45, 3.6), (-.3, 0, 1.2)))
v, out = sys.argv[1:3]; spp = int(sys.argv[3]) if len(sys.argv) > 3 else 64; w = int(sys.argv[4]) if len(sys.argv) > 4 else 960; h = int(sys.argv[5]) if len(sys.argv) > 5 else 540
bpy.ops.wm.open_mainfile(filepath=f'{CACHE}/room.blend'); sc = bpy.context.scene; meta = json.loads(sc['meta']); G = os.environ.get('GROUPS', 'fire,practical,fill,moon').split(',')
if 'fire' in G:
    lights.fire()
    from lightmaps import FIRE_GAIN
    for n in ('flame', 'embers'): bpy.data.materials[n].node_tree.nodes['Emission'].inputs[1].default_value *= FIRE_GAIN
    bpy.data.lights['spill'].energy *= FIRE_GAIN
for g in G[0 if G[0] != 'fire' else 1:]: lights.make(g, meta)
if not sc.world: sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.03, .06, .13, 1)
p, t = V[v]; c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); sc.collection.objects.link(o); sc.camera = o; c.sensor_fit = 'VERTICAL'; c.angle = 38 * 3.14159265 / 180; o.location = b(p); o.rotation_euler = (b(t) - b(p)).to_track_quat('-Z', 'Y').to_euler()
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.samples = spp; cy.use_denoising = True; cy.sample_clamp_indirect = 5; cy.use_light_tree = True; cy.max_bounces = 8; sc.render.resolution_x = w; sc.render.resolution_y = h; sc.view_settings.view_transform = 'AgX'; sc.render.filepath = os.path.abspath(out); sc.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
