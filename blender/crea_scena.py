# Crea in Blender la sfera del Sound Lab con il materiale Poliigon "Metal Steel Brushed".
# Uso:  Blender -b --python blender/crea_scena.py
import bpy, math, os
QUI = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.abspath(os.path.join(QUI, '..', '..', 'texture', 'Poliigon_MetalSteelBrushed_7174', '2K'))
P = 'Poliigon_MetalSteelBrushed_7174_'

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# --- sfera ---
bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=1)
sfera = bpy.context.object; sfera.name = 'Sfera'
bpy.ops.object.shade_smooth()

# --- materiale ---
m = bpy.data.materials.new('Metal Steel Brushed'); m.use_nodes = True
n = m.node_tree.nodes; l = m.node_tree.links; n.clear()
out = n.new('ShaderNodeOutputMaterial'); bsdf = n.new('ShaderNodeBsdfPrincipled')
coord = n.new('ShaderNodeTexCoord'); mapn = n.new('ShaderNodeMapping')
mapn.inputs['Scale'].default_value = (3, 2, 1)       # come nel tool: la texture si ripete 3 x 2
l.new(coord.outputs['UV'], mapn.inputs['Vector'])
def img(nome, srgb):
    t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, P + nome))
    t.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    t.extension = 'REPEAT'; l.new(mapn.outputs['Vector'], t.inputs['Vector']); return t
col, rou, met, nor, ao = img('BaseColor.jpg', True), img('Roughness.jpg', False), img('Metallic.jpg', False), img('Normal.png', False), img('AmbientOcclusion.jpg', False)
mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
l.new(col.outputs['Color'], mix.inputs['A']); l.new(ao.outputs['Color'], mix.inputs['B'])
nm = n.new('ShaderNodeNormalMap')
l.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
l.new(rou.outputs['Color'], bsdf.inputs['Roughness'])
l.new(met.outputs['Color'], bsdf.inputs['Metallic'])
l.new(nor.outputs['Color'], nm.inputs['Color']); l.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
l.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
sfera.data.materials.append(m)

# --- ambiente e luci ---
w = bpy.data.worlds.new('Mondo'); sc.world = w; w.use_nodes = True
wn = w.node_tree.nodes; bg = wn['Background']
sky = wn.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_elevation = math.radians(35); sky.sun_rotation = math.radians(40)
w.node_tree.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = .7
def luce(nome, tipo, pos, en, size=3):
    d = bpy.data.lights.new(nome, tipo); d.energy = en
    if tipo == 'AREA': d.size = size
    o = bpy.data.objects.new(nome, d); sc.collection.objects.link(o); o.location = pos
    o.rotation_euler = (pos[0]*0 + math.radians(60), 0, math.radians(35)) if tipo == 'AREA' else (0, 0, 0)
    return o
luce('Key', 'AREA', (3, -4, 4), 900); luce('Rim', 'AREA', (-4, 3, 2), 500)
cam_d = bpy.data.cameras.new('Camera'); cam = bpy.data.objects.new('Camera', cam_d); sc.collection.objects.link(cam)
cam.location = (0, -5.2, 0); cam.rotation_euler = (math.radians(90), 0, 0); cam_d.lens = 70; sc.camera = cam
sfera.rotation_euler = (math.radians(15), 0, math.radians(20))

# --- render ---
sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = 900
sc.render.filepath = os.path.join(QUI, 'anteprima.png')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(QUI, 'sfera_acciaio.blend'))
bpy.ops.render.render(write_still=True)
print('FATTO')
