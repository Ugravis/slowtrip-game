
import bpy, os, bmesh
ns = {}; exec(bpy.data.texts['slowtrip_lib.py'].as_string(), ns)
PALETTE = ns['PALETTE']; CELLS = ns['CELLS']
# The repo, from the .blend's own folder (assets/blender/): works on any machine.
REPO = os.path.normpath(bpy.path.abspath('//../..'))
OUT = os.path.join(REPO, 'public/models/pickup.glb')
PAL_M = bpy.data.materials['pickup_palette']; GLASS_M = bpy.data.materials['pickup_glass']
DOORS = ('frontLeft', 'frontRight', 'rearLeft', 'rearRight', 'tailgate')
# Nodes of their own: lamp lenses (any shape, the game lights them) and technical parts the game moves
# (`flap_<id>`: origin on the hinge). Kept out of `body`.
PARTS = ('lamp_head', 'lamp_tail', 'flap_fuel')

def run():
    # A missing palette image exports a texture-less, all white model: stop instead.
    img = next((n.image for n in PAL_M.node_tree.nodes if n.type == 'TEX_IMAGE'), None) if PAL_M.use_nodes else None
    if img is None or not (img.packed_file or os.path.exists(bpy.path.abspath(img.filepath))):
        raise RuntimeError(f"palette image not found: {img.filepath if img else 'none'} (keep it beside the .blend)")
    # The image follows the palette (src/game/vehicle/palette.json): written, then saved beside the .blend.
    ns['fill_palette_image'](img)
    img.save()
    s = bpy.context.scene
    for k in list(s.keys()):
        if k.startswith('door_'): s[k] = 0.0
    s.update_tag(); bpy.context.view_layer.update()
    # The game draws the palette one-sided: a face seen from behind shows a hole, two coplanar faces z-fight.
    if not PAL_M.use_backface_culling:
        raise RuntimeError("pickup_palette: turn Backface Culling on (the game draws it one-sided)")
    fights = ns['zfight_check']()
    if fights:
        raise RuntimeError(f"{len(fights)} z-fighting face pairs, fix them first: {fights[:5]}")
    tmp = bpy.data.collections.new('EXPORT_tmp'); s.collection.children.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()

    def baked_copy(src, name, keep=None, at_origin=False):
        me = bpy.data.meshes.new_from_object(src.evaluated_get(dg), depsgraph=dg)
        keys = [(m.name[4:] if m and m.name.startswith('pal_') else None) for m in me.materials]
        if keep is not None:
            bm = bmesh.new(); bm.from_mesh(me)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(keys[f.material_index])], context='FACES')
            bm.to_mesh(me); bm.free()
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        uv = me.uv_layers.new(name='UVMap')
        is_glass = [keys[p.material_index] == 'glass' for p in me.polygons]
        for p in me.polygons:
            k = keys[p.material_index]
            u = ns['palette_u'](k, f'{src.name} face {p.index}') if k != 'glass' else 0.5 / CELLS
            for li in p.loop_indices: uv.data[li].uv = (u, 0.5)
        me.materials.clear()
        if all(is_glass):
            me.materials.append(GLASS_M); idx = [0] * len(is_glass)
        elif any(is_glass):
            me.materials.append(PAL_M); me.materials.append(GLASS_M); idx = [1 if g else 0 for g in is_glass]
        else:
            me.materials.append(PAL_M); idx = [0] * len(is_glass)
        me.polygons.foreach_set('material_index', idx)
        o = bpy.data.objects.new(name, me)
        if not at_origin: o.matrix_world = src.matrix_world.copy()
        tmp.objects.link(o); me.name = name
        return o

    for d in DOORS: bpy.data.objects['door_' + d].name = 'src_door_' + d
    parts = [n for n in PARTS if n in bpy.data.objects]
    for n in parts: bpy.data.objects[n].name = 'src_' + n
    made = []
    try:
        copies = [baked_copy(o, 'tmp_' + o.name) for o in bpy.data.collections['PICKUP'].objects
                  if o.type == 'MESH' and o.name.startswith('body_') and o.name != 'body_glass']
        bpy.ops.object.select_all(action='DESELECT')
        for c in copies: c.select_set(True)
        bpy.context.view_layer.objects.active = copies[0]
        bpy.ops.object.join()
        body = bpy.context.active_object; body.name = 'body'; body.data.name = 'body'; made.append(body)
        made.append(baked_copy(bpy.data.objects['body_glass'], 'glass'))
        for d in DOORS: made.append(baked_copy(bpy.data.objects['src_door_' + d], 'door_' + d))
        for n in parts: made.append(baked_copy(bpy.data.objects['src_' + n], n))
        w = bpy.data.objects['wheel']
        made.append(baked_copy(w, 'wheel_tire', keep=lambda k: k == 'tyre', at_origin=True))
        made.append(baked_copy(w, 'wheel_rim', keep=lambda k: k != 'tyre', at_origin=True))
        bpy.ops.object.select_all(action='DESELECT')
        for o in made: o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                                  export_animations=False, export_cameras=False, export_lights=False, export_extras=False,
                                  export_materials='EXPORT', export_meshopt_compression_enable=True)
        ns['stamp_palette'](OUT)
        return {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made}
    finally:
        for o in made:
            me = o.data; bpy.data.objects.remove(o, do_unlink=True); bpy.data.meshes.remove(me)
        bpy.data.collections.remove(tmp)
        for d in DOORS: bpy.data.objects['src_door_' + d].name = 'door_' + d
        for n in parts: bpy.data.objects['src_' + n].name = n
