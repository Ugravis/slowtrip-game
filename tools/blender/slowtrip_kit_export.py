"""Shared parts kit: every mesh in the KIT collection (named <family>_<part>[_<variant>]), exported to public/models/parts.glb.

Each part is baked at its own origin (its attach point, game chassis axes: x right, y up, -z forward), its
palette keys turned into UVs on the shared palette (`kit_palette`). The layout in the .blend is only for
viewing: positions are not exported. The game picks the variants per vehicle and drives them (see
src/scene/parts/partsKit.ts).
"""
import bpy, os

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'slowtrip_lib.py') if '__file__' in globals() else None
# The repo, from the .blend's own folder (assets/blender/): works on any machine.
REPO = os.path.normpath(bpy.path.abspath('//../..'))
OUT = os.path.join(REPO, 'public/models/parts.glb')
# Parts the game textures itself: cylindrical UVs instead of palette cells.
CYLINDER_UV: set = set()


def palette_material(PALETTE, CELLS, fill):
    """The kit's palette material; its image (packed in the .blend) rewritten from the palette on every run."""
    img = bpy.data.images.get('kit_palette.png') or bpy.data.images.new('kit_palette.png', CELLS, 1)
    fill(img)
    img.pack()
    m = bpy.data.materials.get('kit_palette')
    if m:
        return m
    m = bpy.data.materials.new('kit_palette')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.7
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Closest'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def run(lib):
    """`lib`: slowtrip_lib's namespace (its palette, image fill, cell u and .glb stamp)."""
    pal = palette_material(lib['PALETTE'], lib['CELLS'], lib['fill_palette_image'])
    tmp = bpy.data.collections.new('EXPORT_tmp')
    bpy.context.scene.collection.children.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    made = []
    name_of = {}
    try:
        for src in sorted(bpy.data.collections['KIT'].objects, key=lambda o: o.name):
            if src.type != 'MESH':
                continue
            me = bpy.data.meshes.new_from_object(src.evaluated_get(dg), depsgraph=dg)
            keys = [(m.name[4:] if m and m.name.startswith('pal_') else None) for m in me.materials]
            while me.uv_layers:
                me.uv_layers.remove(me.uv_layers[0])
            uv = me.uv_layers.new(name='UVMap')
            if src.name in CYLINDER_UV:
                # Round the y axis (game), like three's CylinderGeometry: u around, v along. The game draws it
                # with its own textured material.
                import math
                for p in me.polygons:
                    us = []
                    for li in p.loop_indices:
                        v = me.vertices[me.loops[li].vertex_index].co
                        us.append(((math.atan2(v.x, -v.y) / (2 * math.pi)) % 1.0, v.z + 0.5))
                    # A face across the seam: carry its low side past 1, so it doesn't wrap backward.
                    if max(u for u, _ in us) - min(u for u, _ in us) > 0.5:
                        us = [(u + 1 if u < 0.5 else u, w) for u, w in us]
                    for li, t in zip(p.loop_indices, us):
                        uv.data[li].uv = t
            else:
                for p in me.polygons:
                    u = lib['palette_u'](keys[p.material_index] if keys else None, f'{src.name} face {p.index}')
                    for li in p.loop_indices:
                        uv.data[li].uv = (u, 0.5)
            me.materials.clear()
            me.materials.append(pal)
            me.polygons.foreach_set('material_index', [0] * len(me.polygons))
            name = src.name
            src.name = 'src_' + name
            name_of[src.name] = name
            o = bpy.data.objects.new(name, me)
            me.name = name
            tmp.objects.link(o)
            made.append((o, src))
        bpy.ops.object.select_all(action='DESELECT')
        for o, _ in made:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True,
                                  export_animations=False, export_cameras=False, export_lights=False, export_extras=False,
                                  export_materials='EXPORT', export_meshopt_compression_enable=True)
        lib['stamp_palette'](OUT)
        return {o.name: len(o.data.polygons) for o, _ in made}
    finally:
        for o, src in made:
            me = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.meshes.remove(me)
            src.name = name_of[src.name]
        bpy.data.collections.remove(tmp)
