"""Checks the shelf contract: empty user rows, exact board heights, unobstructed sightlines, firebox volume clear."""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import CACHE, b, B2A, Vector
bpy.ops.wm.open_mainfile(filepath=f'{CACHE}/room.blend'); dg = bpy.context.evaluated_depsgraph_get(); sc = bpy.context.scene; bad = 0
def cast(p, d, L): h = sc.ray_cast(dg, b(p), b(d), distance=L); return (h[0], tuple(round(x, 4) for x in B2A @ h[1]) if h[0] else None, h[4].name if h[0] else None)
for y in (.94, 1.31, 1.68, 2.05):
    for x in (.47, .8, 1.35, 1.9, 2.23):
        d = cast((x, y + .16, .2), (0, -1, 0), 1); u = cast((x, y + .16, .2), (0, 1, 0), 1); k = cast((x, y + .16, .33), (0, 0, -1), 1)
        if abs(d[1][1] - y) > .0006 or u[1][1] - y < .3345 or k[1][2] > .0155: bad += 1; print('ROW', y, x, d, u, k)
    for z in (.05, .2, .31):
        h = cast((.47, y + .1, z), (1, 0, 0), 1.76)
        if h[0]: bad += 1; print('OBSTRUCTED', y, z, h)
        a, c = cast((1.35, y + .1, z), (-1, 0, 0), 2), cast((1.35, y + .1, z), (1, 0, 0), 2)
        if abs(a[1][0] - .46) > .001 or abs(c[1][0] - 2.24) > .001: bad += 1; print('SIDES', a, c)
for cam in ((.35, 1.38, 4.35), (.30, 1.42, 4.75), (1.35, 1.55, 1.75)):
    for y in (.95, 1.0, 1.1, 1.35, 1.7, 2.2, 2.3):
        for i in range(17):
            t = Vector((.48 + 1.74 * i / 16, y, .31)); d = t - Vector(cam); h = cast(cam, d.normalized(), d.length - .01)
            if h[0]: bad += 1; print('SIGHT', cam, tuple(t), h)
for x in (-1.1, -.75, -.4):
    for y in (.2, .5, .85):
        h = cast((x, y, .40), (0, 0, -1), .44)
        if h[0]: bad += 1; print('FIREBOX', x, y, h)
print('verify:', 'OK' if not bad else f'{bad} problems')
