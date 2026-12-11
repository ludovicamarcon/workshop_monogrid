# Anteprima del materiale "peli lunghi": sfera con peli (particelle hair) renderizzata con Cycles.
import bpy, math, os
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = 1000
sc.render.film_transparent = False
try:
    sc.cycles_curves.shape = 'THICK'; sc.cycles_curves.subdivisions = 3
except Exception as e: print('curves',e)

# sfondo scuro
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.012, 0.013, 0.02, 1)

# sfera
bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=64, ring_count=40)
o = bpy.context.object
bpy.ops.object.shade_smooth()

# materiale pelo
m = bpy.data.materials.new('pelo'); m.use_nodes = True
nt = m.node_tree; nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputMaterial')
hair = nt.nodes.new('ShaderNodeBsdfHairPrincipled')
hair.parametrization = 'COLOR'
hair.inputs['Color'].default_value = (0.45, 0.2, 0.07, 1)
hair.inputs['Roughness'].default_value = 0.35
nt.links.new(hair.outputs[0], out.inputs[0])
o.data.materials.append(m)

# particelle hair
bpy.ops.object.particle_system_add()
ps = o.particle_systems[0].settings
ps.type = 'HAIR'
ps.count = 9000
ps.hair_length = 0.75
ps.hair_step = 5
ps.child_type = 'INTERPOLATED'
ps.child_percent = 12
ps.rendered_child_count = 70
ps.child_length = 1.0
ps.child_length_threshold = 0.4
ps.clump_factor = 0.45
ps.use_clump_noise = True
ps.roughness_1 = 0.12
ps.kink = 'WAVE'
ps.kink_amplitude = 0.08
ps.kink_frequency = 4
ps.child_radius = 0.12
ps.root_radius = 0.6 if hasattr(ps, 'root_radius') else 1
try:
    ps.radius_scale = 0.003
except Exception: pass
ps.effector_weights.gravity = 0.25
ps.use_advanced_hair = True

# luci: frontale alta a destra calda, da dietro in basso a sinistra
def light(name, loc, energy, col):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.size = 3; d.color = col
    l = bpy.data.objects.new(name, d); sc.collection.objects.link(l); l.location = loc
    c = l.constraints.new('TRACK_TO'); c.target = o; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
light('key', (3, -4.4, 3.4), 600, (1, .82, .63))
light('rim', (-1.6, 6, -1.2), 500, (1, 1, 1))

cam = bpy.data.cameras.new('c'); cam.lens = 60
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -8.2, 1.0)
c = co.constraints.new('TRACK_TO'); c.target = o; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'

here = os.path.dirname(bpy.data.filepath) or os.path.dirname(os.path.abspath(__file__))
sc.render.filepath = os.path.join(here, 'anteprima_pelo.png')
bpy.ops.render.render(write_still=True)
print('PELO FATTO')
