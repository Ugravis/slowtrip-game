"""Collision hulls: every mesh `col_*` in the <VEHICLE>_collision collection, exported as convex hull points
(game chassis space: x right, y up, -z forward) to src/game/vehicle/models/<vehicle>Hulls.ts.

Rules: each hull convex, a few points (<= 16). Keep what the walker stands in hollow: a bed is a floor and
its walls, never one block. `col_door_<id>` swings with body door <id> (a tailgate).
"""
import bpy, os

# The repo, from the .blend's own folder (assets/blender/): works on any machine.
REPO = os.path.normpath(bpy.path.abspath('//../..'))


def run(vehicle):
    coll = bpy.data.collections[vehicle.upper() + '_collision']
    const = vehicle.upper() + '_HULLS'
    out = ['// Generated from the .blend (tools/blender/slowtrip_hulls.py): do not edit by hand.',
           "import type { BodyHull } from '../vehicleConfig'", '',
           '/** Chassis collision hulls, game chassis space: each one convex, a few points. */',
           'export const %s: readonly BodyHull[] = [' % const]
    for o in sorted(coll.objects, key=lambda o: o.name):
        if o.type != 'MESH' or not o.name.startswith('col_'):
            continue
        name = o.name[4:]
        pts = []
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            p = (round(w.x, 4) + 0.0, round(w.z, 4) + 0.0, round(-w.y, 4) + 0.0)
            if p not in pts:
                pts.append(p)
        door = name[5:] if name.startswith('door_') else None
        out.append('  {')
        out.append("    name: '%s'," % name)
        if door:
            out.append("    door: '%s'," % door)
        out.append('    points: [')
        for x, y, z in pts:
            out.append('      { x: %g, y: %g, z: %g },' % (x, y, z))
        out.append('    ],')
        out.append('  },')
    out.append(']')
    path = '%s/src/game/vehicle/models/%sHulls.ts' % (REPO, vehicle)
    open(path, 'w').write('\n'.join(out) + '\n')
    return path
