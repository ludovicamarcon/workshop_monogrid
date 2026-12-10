# Esporta il giardino in .glb ottimizzato + griglia di collisione + punti di interesse.
# Gira in background su UNA COPIA del file .blend: non salva mai nulla.
# Uso:  cp giardino_orto_santa_chiara.blend /tmp/giardino.blend
#       OUT=public/models /Applications/Blender.app/Contents/MacOS/Blender -b /tmp/giardino.blend --python scripts/esporta-giardino/esporta_giardino.py
# (il file matcol.py deve stare nella stessa cartella; con MAPPA=1 scrive anche reach.ppm, una mappa di controllo)
import bpy, numpy as np, json, os, sys, math, collections
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from matcol import mat_color
OUT = os.environ['OUT']
CELL = 0.25
X0, X1 = -50.0, 66.0          # mondo Blender, X
Z0, Z1 = -60.0, 44.0          # coordinate three: Z = -Y Blender
SOLID_PREFIX = ('1_sentiero_', '2_muri_', '3_terreno', 'edificio_est_corpo', 'edificio_est_ala_L', 'casa_ala_',
                'fabbricato_', 'corpo_nord', 'terrazza_', 'casotto_', 'orto_parapetto', 'orto_sentiero_terra')
SOLID_EXACT = ('orto_vasca_1', 'orto_vasca_2', 'orto_vasca_3')
SLOPE = 2.4   # pendenza massima (m di dislivello per m di cammino)

# ---------------------------------------------------------------- 1. griglia del suolo (geometria originale)
dg = bpy.context.evaluated_depsgraph_get()
V, T, off = [], [], 0
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.visible_get(): continue
    if not (o.name.startswith(SOLID_PREFIX) or o.name in SOLID_EXACT): continue
    eo = o.evaluated_get(dg); me = eo.to_mesh(); n = len(me.vertices)
    co = np.empty(n * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.array(o.matrix_world, dtype=np.float32)
    V.append(co @ M[:3, :3].T + M[:3, 3])
    me.calc_loop_triangles()
    tv = np.empty(len(me.loop_triangles) * 3, dtype=np.int32); me.loop_triangles.foreach_get('vertices', tv)
    T.append(tv.reshape(-1, 3) + off); off += n; eo.to_mesh_clear()
V = np.concatenate(V); T = np.concatenate(T)
bvh = BVHTree.FromPolygons([tuple(map(float, v)) for v in V], [tuple(map(int, t)) for t in T])
nx = int((X1 - X0) / CELL); nz = int((Z1 - Z0) / CELL)
H = np.full((nz, nx), -32768, dtype=np.int16)
d = Vector((0, 0, -1))
for j in range(nz):
    zb = Z0 + (j + 0.5) * CELL
    for i in range(nx):
        hit = bvh.ray_cast(Vector((X0 + (i + 0.5) * CELL, -zb, 80.0)), d)
        if hit[0] is not None: H[j, i] = int(round(hit[0].z * 100))
Hm = np.where(H > -32768, H / 100.0, np.nan)
def cell(x, z): return int((z - Z0) / CELL), int((x - X0) / CELL)   # (riga, colonna) da coordinate three
def center(j, i): return X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL

# raggiungibilita' dal punto di partenza (stessa regola del browser)
def reach_from(start):
    seen = np.zeros(H.shape, bool); q = collections.deque([start]); seen[start] = True
    while q:
        j, i = q.popleft()
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1):
                if not (dj or di): continue
                a, b = j + dj, i + di
                if 0 <= a < nz and 0 <= b < nx and not seen[a, b] and not np.isnan(Hm[a, b]):
                    dist = CELL * math.hypot(dj, di)
                    if abs(Hm[a, b] - Hm[j, i]) <= SLOPE * dist: seen[a, b] = True; q.append((a, b))
    return seen
def nearest_valid(x, z, mask=None):
    j0, i0 = cell(x, z); best = None
    for r in range(0, 200):
        for j in range(j0 - r, j0 + r + 1):
            for i in range(i0 - r, i0 + r + 1):
                if max(abs(j - j0), abs(i - i0)) != r or not (0 <= j < nz and 0 <= i < nx): continue
                if np.isnan(Hm[j, i]) or (mask is not None and not mask[j, i]): continue
                dd = (j - j0) ** 2 + (i - i0) ** 2
                if best is None or dd < best[0]: best = (dd, j, i)
        if best: return best[1], best[2]
    return None
SP_X, SP_Y = 4.2, -3.4   # sentiero dell'orto (mondo Blender)
sp = nearest_valid(SP_X, -SP_Y)
R = reach_from(sp)
print("celle valide", int((~np.isnan(Hm)).sum()), "raggiungibili", int(R.sum()))
H.astype('<i2').tofile(os.path.join(OUT, 'giardino-suolo.bin'))

# ---------------------------------------------------------------- 2. punti di interesse (posizioni dai dati reali)
def wb(o):
    cs = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return Vector((min(c.x for c in cs), min(c.y for c in cs), min(c.z for c in cs))), Vector((max(c.x for c in cs), max(c.y for c in cs), max(c.z for c in cs)))
def objpos(name):
    a, b = wb(bpy.data.objects[name]); return (a + b) / 2
POIS = []   # id, nome, tipo, sorgente, posizione mondo Blender
def add(pid, nome, tipo, src, p): POIS.append(dict(id=pid, nome=nome, tipo=tipo, sorgente=src, p=Vector(p)))
add('scritta-usm', 'Scritta USM', 'oggetto', 'scritta_USM', objpos('scritta_USM'))
for k in (1, 2, 3): add(f'vasca-{k}', 'Vasca di pietra con rosmarino', 'oggetto', f'orto_vasca_{k}', objpos(f'orto_vasca_{k}'))
for k in range(1, 6): add(f'albero-orto-{k}', f"Albero dell'orto {k}", 'oggetto', f'orto_albero_{k}', objpos(f'orto_albero_{k}'))
add('cestino', 'Cestino', 'oggetto', 'orto_cestino', objpos('orto_cestino'))
add('parapetto', 'Parapetto di pietra', 'oggetto', 'orto_parapetto', objpos('orto_parapetto'))
add('albero-giallo', 'Albero dalle foglie gialle', 'oggetto', '6_alberi_bark_red/leaf_yellow/blue_paint/hose', (3.3, 8.9, 0.0))
for n, p in enumerate([(-0.3, 12.4, 0), (-5.9, -11.5, 0), (-17.7, -24.4, 0)], 1): add(f'lampione-{n}', 'Lampione', 'oggetto', 'props_5 (lamp_grey/lamp_glass)', p)
add('cartello-verde', 'Cartello verde', 'oggetto', 'props_5 (sign_green)', (2.9, 12.7, 0))
add('paletto-rosso', 'Paletto rosso', 'oggetto', 'props_5 (red_paint)', (-11.4, -11.3, 0))
add('bidone', 'Bidone', 'oggetto', 'props_5 (bin)', (-16.6, -20.1, 0))
add('bandiera-blu', 'Bandiera blu sul tetto', 'oggetto', '7_vegetazione_dettagli_flag_blue', (28.8, 21.4, 0))
BUILD = [('casa_ala_A', 'Casa, ala A'), ('corpo_nord', 'Corpo nord'), ('fabbricato_ovest_1', 'Fabbricato ovest'),
         ('casotto_NE', 'Casotto nord-est'), ('edificio_est_corpo', 'Edificio est'), ('edificio_est_ala_L', 'Edificio est, ala L'),
         ('edificio_est_pergola', 'Pergola'), ('edificio_est_passerella', 'Passerella'), ('terrazza_NE', 'Terrazza nord-est'), ('terrazza_SE', 'Terrazza sud-est')]
for n, lab in BUILD: add(n, lab, 'edificio', n, objpos(n))
# laboratorio USMA Radio: porta a livello del suolo di casa_ala_B (red_frame + glass_dark, h 1.7 m) -> scelta plausibile, da confermare
add('laboratorio', 'Laboratorio USMA Radio', 'laboratorio', 'casa_ala_B (porta in 2.4,-25.3)', (2.4, -25.3, 0.0))
res = []
def dist_aabb(x, zb, name):   # distanza orizzontale (mondo Blender) dal punto al riquadro dell'oggetto
    a, b = wb(bpy.data.objects[name]); return math.hypot(max(a.x - x, 0, x - b.x), max(a.y - zb, 0, zb - b.y))
for p in POIS:
    t = nearest_valid(p['p'].x, -p['p'].y, R)
    x, z = center(*t); y = float(Hm[t])
    if p['tipo'] == 'edificio':
        if dist_aabb(x, -z, p['id']) > 4.0: print("SCARTATO (non raggiungibile)", p['id']); continue
    elif p['tipo'] == 'oggetto':
        if math.hypot(x - p['p'].x, z + p['p'].y) > 4.0: print("SCARTATO (non raggiungibile)", p['id']); continue
    res.append(dict(id=p['id'], nome=p['nome'], tipo=p['tipo'], sorgente=p['sorgente'],
                    pos=[round(x, 2), round(y, 2), round(z, 2)],
                    raggio=3.5 if p['tipo'] != 'edificio' else 4.5))
sx, sz = center(*sp)
meta = dict(note="Coordinate three.js (Y verso l'alto), metri. Il suolo e' in giardino-suolo.bin (int16 LE, centimetri, -32768 = vuoto, righe lungo Z).",
            spawn=[round(sx, 2), round(float(Hm[sp]), 2), round(sz, 2)],
            suolo=dict(file='giardino-suolo.bin', x0=X0, z0=Z0, cell=CELL, nx=nx, nz=nz, pendenzaMax=SLOPE),
            punti=res)
json.dump(meta, open(os.path.join(OUT, 'giardino-punti.json'), 'w'), ensure_ascii=False, indent=1)
for r in res: print(r['id'], r['pos'], r['sorgente'])
if os.environ.get('MAPPA'):   # mappa di controllo (verde = raggiungibile), solo se serve
    img = np.zeros((nz, nx, 3), np.uint8)
    g = np.clip((np.nan_to_num(Hm, nan=-5) + 3) / 20, 0, 1)
    img[..., 0] = img[..., 1] = img[..., 2] = (g * 200).astype(np.uint8)
    img[R] = (img[R] * 0.3 + np.array([0, 150, 0])).astype(np.uint8)
    img[np.isnan(Hm)] = (255, 0, 255)
    for p in POIS:
        j, i = cell(p['p'].x, -p['p'].y)
        if 0 <= j < nz and 0 <= i < nx: img[max(0,j-2):j+3, max(0,i-2):i+3] = (255, 255, 0)
    for r in res:
        j, i = cell(r['pos'][0], r['pos'][2]); img[max(0,j-2):j+3, max(0,i-2):i+3] = (255, 0, 0) if r['id'] != 'laboratorio' else (0, 255, 255)
    j, i = sp; img[j-3:j+4, i-3:i+4] = (255, 255, 255)
    open(os.path.join(OUT, 'reach.ppm'), 'wb').write(b'P6 %d %d 255\n' % (nx, nz) + img.tobytes())

# ---------------------------------------------------------------- 3. pulizia scena
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT') or not o.visible_get() or o.hide_viewport:
        bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
f = bpy.data.objects['scritta_USM']; bpy.context.view_layer.objects.active = f; f.select_set(True)
bpy.ops.object.convert(target='MESH')

# ---------------------------------------------------------------- 4. alleggerimento (decimazione)
BUDGET = {'1_sentiero_scalini_cobble': 60000, '2_muri_stone_rubble': 28000, '2_muri_stone_grey': 32000,
          '2_muri_stone_beige': 28000, '2_muri_cap_stone': 9000, '2_muri_stone_gold': 12000, '6_alberi_bark': 30000,
          '7_vegetazione_dettagli_rosemary': 12000, 'edificio_est_corpo': 36000}
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
for name, target in BUDGET.items():
    o = bpy.data.objects[name]; n = tris(o)
    o.data = o.data.copy()
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    m = o.modifiers.new('Dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = min(1.0, target / n)
    bpy.ops.object.modifier_apply(modifier='Dec')
    print("decimato", name, n, '->', tris(o))

# ---------------------------------------------------------------- 5. materiali piatti + variazione di colore nei vertici
TWEAK = {'stone_grey': (0.9, 0.92, 1.0), 'cap_stone': (1.1, 1.08, 1.05), 'plaster': (1.0, 0.95, 0.88)}
def flat_material(m):
    b0 = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    rough = b0.inputs['Roughness'].default_value; metal = b0.inputs['Metallic'].default_value
    em = tuple(b0.inputs['Emission Color'].default_value[:3]); es = b0.inputs['Emission Strength'].default_value
    c = mat_color(m); tw = TWEAK.get(m.name, (1, 1, 1)); c = tuple(min(1.0, c[i] * tw[i]) for i in range(3))
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs[0], out.inputs[0])
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = max(rough, 0.2 if m.name == 'glass_dark' else rough)
    b.inputs['Metallic'].default_value = metal
    if es > 0.01:
        b.inputs['Emission Color'].default_value = (*em, 1); b.inputs['Emission Strength'].default_value = es
for m in bpy.data.materials:
    if m.users and m.use_nodes: flat_material(m)
def smooth_noise(p, f):
    x, y, z = p[:, 0] * f, p[:, 1] * f, p[:, 2] * f
    return 0.5 + 0.25 * (np.sin(x * 1.3 + np.sin(y * 0.9)) + np.sin(y * 1.7 + np.sin(z * 1.1 + x * 0.4)) * np.cos(z * 0.8 + x * 0.6))
FREQ = {'grass': 0.35, 'orto_terra': 0.5}
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    me = o.data
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    nv = len(me.vertices); co = np.empty(nv * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.array(o.matrix_world, dtype=np.float32); w = co @ M[:3, :3].T + M[:3, 3]
    nl = len(me.loops); vi = np.empty(nl, dtype=np.int32); me.loops.foreach_get('vertex_index', vi)
    pi = np.empty(nl, dtype=np.int32); me.loops.foreach_get('polygon_index' if hasattr(me.loops[0], 'polygon_index') else 'vertex_index', pi) if False else None
    mats = [s.material.name if s.material else '' for s in o.material_slots]
    fr = FREQ.get(mats[0] if mats else '', 1.1)
    k = 0.72 + 0.5 * (0.6 * smooth_noise(w, fr) + 0.4 * smooth_noise(w + 17.3, fr * 3.1))
    colv = np.repeat(k[vi][:, None], 4, axis=1).astype(np.float32); colv[:, 3] = 1.0
    attr = me.color_attributes.new('Variazione', 'FLOAT_COLOR', 'CORNER')
    attr.data.foreach_set('color', colv.ravel())
    me.color_attributes.active_color = attr; me.color_attributes.render_color_index = 0

# ---------------------------------------------------------------- 6. esportazione glb
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'giardino.glb'), export_format='GLB', use_visible=True,
    export_cameras=False, export_lights=False, export_apply=True, export_yup=True, export_materials='EXPORT',
    export_vertex_color='ACTIVE', export_texcoords=False, export_normals=True, export_tangents=False, export_attributes=False,
    export_animations=False, export_extras=False, export_meshopt_compression_enable=True, export_draco_mesh_compression_enable=False,
    export_gpu_instances=False)
print("FATTO", os.path.getsize(os.path.join(OUT, 'giardino.glb')))
