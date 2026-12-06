
import bpy

DOORS = [('frontLeft', 'Avant gauche'), ('frontRight', 'Avant droite'), ('rearLeft', 'Arrière gauche'), ('rearRight', 'Arrière droite'), ('tailgate', 'Hayon')]
REFS = [('REF_volumes', 'Volumes'), ('REF_roues', 'Roues'), ('REF_debattement', 'Débattement'), ('REF_chassis', 'Châssis'), ('REF_points', 'Points'), ('REF_sol', 'Sol')]
CYCLE = (1, 24, 48, 72)


def set_all(scene, value):
    for did, _ in DOORS:
        scene[f'door_{did}'] = value
    for o in bpy.data.objects:
        o.update_tag()
    scene.update_tag()


class SLOWTRIP_OT_doors_set(bpy.types.Operator):
    bl_idname = 'slowtrip.doors_set'
    bl_label = 'Régler les portes'
    bl_options = {'REGISTER', 'UNDO'}
    value: bpy.props.FloatProperty(default=1.0)

    def execute(self, context):
        stop_cycle(context)
        set_all(context.scene, self.value)
        return {'FINISHED'}


class SLOWTRIP_OT_door_toggle(bpy.types.Operator):
    bl_idname = 'slowtrip.door_toggle'
    bl_label = 'Ouvrir / fermer'
    bl_options = {'REGISTER', 'UNDO'}
    door: bpy.props.StringProperty()

    def execute(self, context):
        s = context.scene
        key = f'door_{self.door}'
        s[key] = 0.0 if s.get(key, 0.0) > 0.5 else 1.0
        s.update_tag()
        return {'FINISHED'}


def stop_cycle(context):
    s = context.scene
    if context.screen and context.screen.is_animation_playing:
        bpy.ops.screen.animation_cancel(restore_frame=False)
    if s.animation_data and s.animation_data.action:
        act = s.animation_data.action
        s.animation_data.action = None
        if act.users == 0:
            bpy.data.actions.remove(act)


class SLOWTRIP_OT_doors_cycle(bpy.types.Operator):
    bl_idname = 'slowtrip.doors_cycle'
    bl_label = 'Animer les portes'
    bl_description = 'Boucle : ouverture, pause, fermeture'

    def execute(self, context):
        s = context.scene
        stop_cycle(context)
        for did, _ in DOORS:
            key = f'door_{did}'
            for f, v in zip(CYCLE, (0.0, 1.0, 1.0, 0.0)):
                s[key] = v
                s.keyframe_insert(data_path=f'["{key}"]', frame=f)
        s.frame_start, s.frame_end = CYCLE[0], CYCLE[-1]
        s.frame_set(CYCLE[0])
        bpy.ops.screen.animation_play()
        return {'FINISHED'}


class SLOWTRIP_OT_doors_stop(bpy.types.Operator):
    bl_idname = 'slowtrip.doors_stop'
    bl_label = 'Arrêter'

    def execute(self, context):
        stop_cycle(context)
        set_all(context.scene, 0.0)
        return {'FINISHED'}


class SLOWTRIP_OT_ref_lock(bpy.types.Operator):
    bl_idname = 'slowtrip.ref_lock'
    bl_label = 'Verrouiller le gabarit'
    lock: bpy.props.BoolProperty(default=True)

    def execute(self, context):
        root = bpy.data.collections.get('REF_gabarit')
        if root:
            for o in root.all_objects:
                o.hide_select = self.lock
        return {'FINISHED'}


class SLOWTRIP_PT_doors(bpy.types.Panel):
    bl_label = 'Portes'
    bl_idname = 'SLOWTRIP_PT_doors'
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'SlowTrip'

    def draw(self, context):
        s = context.scene
        col = self.layout.column(align=True)
        for did, label in DOORS:
            key = f'door_{did}'
            if key not in s:
                continue
            row = col.row(align=True)
            row.prop(s, f'["{key}"]', text=label, slider=True)
            op = row.operator('slowtrip.door_toggle', text='', icon='ARROW_LEFTRIGHT')
            op.door = did
        row = self.layout.row(align=True)
        row.operator('slowtrip.doors_set', text='Tout ouvrir', icon='UNLOCKED').value = 1.0
        row.operator('slowtrip.doors_set', text='Tout fermer', icon='LOCKED').value = 0.0
        row = self.layout.row(align=True)
        row.operator('slowtrip.doors_cycle', text='Animer', icon='PLAY')
        row.operator('slowtrip.doors_stop', text='Arrêter', icon='PAUSE')


class SLOWTRIP_PT_ref(bpy.types.Panel):
    bl_label = 'Gabarit'
    bl_idname = 'SLOWTRIP_PT_ref'
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'SlowTrip'

    def draw(self, context):
        col = self.layout.column(align=True)
        layer = context.view_layer.layer_collection.children.get('REF_gabarit')
        if layer:
            col.prop(layer, 'hide_viewport', text='Gabarit entier', toggle=True, invert_checkbox=False)
            for name, label in REFS:
                lc = layer.children.get(name)
                if lc:
                    col.prop(lc, 'hide_viewport', text=label, toggle=True)
        row = self.layout.row(align=True)
        row.operator('slowtrip.ref_lock', text='Verrouiller', icon='RESTRICT_SELECT_ON').lock = True
        row.operator('slowtrip.ref_lock', text='Déverrouiller', icon='RESTRICT_SELECT_OFF').lock = False


CLASSES = (SLOWTRIP_OT_doors_set, SLOWTRIP_OT_door_toggle, SLOWTRIP_OT_doors_cycle, SLOWTRIP_OT_doors_stop, SLOWTRIP_OT_ref_lock, SLOWTRIP_PT_doors, SLOWTRIP_PT_ref)


def register():
    for c in CLASSES:
        if hasattr(bpy.types, c.__name__):
            try:
                bpy.utils.unregister_class(getattr(bpy.types, c.__name__))
            except RuntimeError:
                pass
        bpy.utils.register_class(c)


register()
