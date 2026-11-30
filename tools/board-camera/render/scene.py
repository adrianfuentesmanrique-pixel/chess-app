"""Render labelled pictures of Adrian's board for training (dev only, nothing ships).

Run by Blender, headless:
  blender.exe -b --python tools/board-camera/render/scene.py -- <out dir> <first> <count> [eevee|cycles]

Builds the board and a German-Staunton wooden set like Adrian's (boxwood and
rosewood pieces, maple and striped-walnut squares, a mahogany frame) from
lathe profiles — no downloaded models — then for each picture: a position from
the app's own puzzle files (real game positions, Lichess CC0), random light,
room clutter, phone-like camera. Writes <out>/r<NNNNN>.jpg and .json with the
FEN, the four board corners in pixels (a1, h1, h8, a8 outer corners) and the
focal length in pixels.

Board units: one square = 1, file a..h along x 0..8, rank 1..8 along y 0..8,
the playing surface at z = 0 — the same frame tools/board-camera/crops.py uses.
"""
import bpy, bmesh, math, random, json, os, sys, glob
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUTDIR = argv[0] if argv else os.path.join(os.environ.get('TEMP', '.'), 'render')
FIRST = int(argv[1]) if len(argv) > 1 else 0
COUNT = int(argv[2]) if len(argv) > 2 else 4
ENGINE = argv[3] if len(argv) > 3 else 'eevee'
os.makedirs(OUTDIR, exist_ok=True)
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))

# The photos' own positions are never rendered: they stay an honest test.
TEST_FENS = {
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',
    'r1bqkbnr/1pp1pppp/p1n5/1B1p4/4P3/5N2/PPPP1PPP/RNBQK2R',
    'r2qr1k1/bpp2pp1/p1n1bn1p/3pp3/4P3/1BPP1NNP/PP3PP1/R1BQR1K1',
    'r3k2r/pp6/8/8/8/8/5PPP/R3K3',
    'r3k2r/pp6/8/8/8/5PPP/8/R3K3',
}

def srgb(c):
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1,)

# ── scene reset ──
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

def link(ob):
    col.objects.link(ob); return ob

def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return link(bpy.data.objects.new(name, me))

def smooth(ob):
    for p in ob.data.polygons: p.use_smooth = True

# ── materials ──
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']

def wood(name, base, dark, scale=(1, 12, 1), rough=0.35, stripes=True):
    """A varnished wood: a colour ramp driven by grain noise (stretched along y)."""
    m, n, l, bsdf = mat(name)
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = scale
    l.new(tc.outputs['Object'], mp.inputs['Vector'])
    if stripes:
        tex = n.new('ShaderNodeTexWave'); tex.inputs['Scale'].default_value = 9
        tex.inputs['Distortion'].default_value = 1.2; tex.inputs['Detail'].default_value = 2
    else:
        tex = n.new('ShaderNodeTexNoise'); tex.inputs['Scale'].default_value = 4
    l.new(mp.outputs['Vector'], tex.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = srgb(base); ramp.color_ramp.elements[1].color = srgb(dark)
    l.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    l.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    return m, ramp

def plain(name, c, rough=0.6):
    m, n, l, bsdf = mat(name)
    bsdf.inputs['Base Color'].default_value = srgb(c); bsdf.inputs['Roughness'].default_value = rough
    return m, bsdf

M_LIGHT, R_LIGHT = wood('maple', (0.93, 0.84, 0.64), (0.86, 0.74, 0.52), (1, 6, 1), 0.3, stripes=False)
M_DARK, R_DARK = wood('walnut', (0.55, 0.33, 0.18), (0.38, 0.20, 0.10), (1, 0.15, 1), 0.3)
M_FRAME, R_FRAME = wood('mahogany', (0.50, 0.19, 0.12), (0.40, 0.13, 0.08), (1, 3, 1), 0.35, stripes=False)
M_WHITE, R_WHITE = wood('boxwood', (0.82, 0.60, 0.36), (0.70, 0.47, 0.24), (8, 8, 1), 0.3, stripes=False)
M_BLACK, R_BLACK = wood('rosewood', (0.36, 0.15, 0.09), (0.22, 0.08, 0.05), (8, 8, 1), 0.3, stripes=False)

# ── the board ──
def box(name, x0, y0, z0, x1, y1, z1, material):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
    ob = mesh_obj(name, bm); ob.data.materials.append(material); return ob

def build_board(border):
    # squares, each its own slab so grain runs differently per square
    for i in range(8):
        for j in range(8):
            ob = box(f'sq{i}{j}', i, j, -0.12, i + 1, j + 1, 0, M_LIGHT if (i + j) % 2 else M_DARK)
            ob.rotation_euler.z = 0  # grain along y, as on the real board
    b = border
    box('frameS', -b, -b, -0.13, 8 + b, 0, -0.005, M_FRAME)
    box('frameN', -b, 8, -0.13, 8 + b, 8 + b, -0.005, M_FRAME)
    box('frameW', -b, 0, -0.13, 0, 8, -0.005, M_FRAME)
    box('frameE', 8, 0, -0.13, 8 + b, 8, -0.005, M_FRAME)
    # the thin light inlay line just outside the squares
    inl, _ = plain('inlay', (0.85, 0.75, 0.55), 0.4)
    w = 0.04
    box('inS', -w, -w, -0.12, 8 + w, 0, -0.003, inl); box('inN', -w, 8, -0.12, 8 + w, 8 + w, -0.003, inl)
    box('inW', -w, 0, -0.12, 0, 8, -0.003, inl); box('inE', 8, 0, -0.12, 8 + w, 8, -0.003, inl)

build_board(0.8)

# ── the pieces: lathe profiles (radius, height), one square = 1 ──
def arc(cz, r, a0, a1, n=10, cr=0.0):
    return [(cr + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]

BASE = lambda r: [(0, 0), (r, 0), (r, 0.04), (r - 0.02, 0.06), (r - 0.01, 0.09), (r - 0.06, 0.12)]
PROFILES = {
    'p': BASE(0.27) + [(0.17, 0.17), (0.11, 0.30), (0.09, 0.42), (0.17, 0.46), (0.17, 0.49), (0.09, 0.52)] + [p for p in arc(0.68, 0.16, -70, 90) if p[0] >= 0],
    'r': BASE(0.31) + [(0.22, 0.18), (0.18, 0.40), (0.17, 0.66), (0.24, 0.70), (0.24, 0.74), (0.19, 0.77), (0.22, 0.80), (0.22, 1.0), (0.15, 1.0), (0.15, 0.93), (0, 0.93)],
    'b': BASE(0.30) + [(0.19, 0.18), (0.12, 0.45), (0.10, 0.78), (0.20, 0.82), (0.20, 0.86), (0.10, 0.90)] + [(0.17 * math.cos(a), 1.10 + 0.21 * math.sin(a)) for a in [math.radians(x) for x in range(-60, 91, 10)]][:-1] + [(0.04, 1.30)] + [p for p in arc(1.34, 0.05, -90, 90, 6) if p[0] >= 0],
    'q': BASE(0.33) + [(0.21, 0.19), (0.13, 0.50), (0.11, 0.92), (0.22, 0.97), (0.22, 1.01), (0.11, 1.05), (0.12, 1.15), (0.19, 1.33), (0.21, 1.38), (0.16, 1.41), (0.12, 1.43)] + [p for p in arc(1.50, 0.07, -90, 90, 6) if p[0] >= 0],
    'k': BASE(0.35) + [(0.22, 0.20), (0.14, 0.55), (0.12, 1.02), (0.24, 1.07), (0.24, 1.11), (0.12, 1.15), (0.13, 1.25), (0.21, 1.45), (0.22, 1.49), (0.10, 1.54), (0, 1.55)],
    'n': BASE(0.30) + [(0.22, 0.20), (0.24, 0.24), (0, 0.25)],
}

def lathe(name, prof, seg=40):
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        if r < 1e-4:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1: continue
        for k in range(seg):
            if len(a) == 1: bm.faces.new((a[0], b[k], b[(k + 1) % seg]))
            elif len(b) == 1: bm.faces.new((a[k], a[(k + 1) % seg], b[0]))
            else: bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm); smooth(ob); return ob

def cutter(name, x0, y0, z0, x1, y1, z1, rot=0):
    c, _ = plain('cut', (1, 1, 1))
    ob = box(name, x0, y0, z0, x1, y1, z1, c); ob.rotation_euler.z = rot; ob.hide_render = True
    return ob

def bool_cut(ob, cut):
    md = ob.modifiers.new('cut', 'BOOLEAN'); md.object = cut; md.operation = 'DIFFERENCE'
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.data.objects.remove(cut)

def join(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join(); return obs[0]

def knight_head(name):
    """The horse's head: a side profile (y forward, z up) extruded across x."""
    pts = [(-0.20, 0.22), (-0.22, 0.50), (-0.17, 0.80), (-0.08, 1.02), (-0.02, 1.13), (0.04, 1.08), (0.09, 1.13),
           (0.12, 1.02), (0.22, 0.92), (0.33, 0.80), (0.35, 0.71), (0.28, 0.66), (0.16, 0.66), (0.08, 0.60),
           (0.14, 0.45), (0.18, 0.22)]
    bm = bmesh.new(); t = 0.13
    front = [bm.verts.new((-t, y, z)) for y, z in pts]; back = [bm.verts.new((t, y, z)) for y, z in pts]
    bm.faces.new(front); bm.faces.new(back[::-1]); n = len(pts)
    for k in range(n): bm.faces.new((front[k], front[(k + 1) % n], back[(k + 1) % n], back[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm)
    md = ob.modifiers.new('bev', 'BEVEL'); md.width = 0.05; md.segments = 3
    md2 = ob.modifiers.new('sub', 'SUBSURF'); md2.levels = 1; md2.render_levels = 1
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='bev'); bpy.ops.object.modifier_apply(modifier='sub')
    smooth(ob); return ob

def make_piece(kind):
    ob = lathe('T' + kind, PROFILES[kind])
    if kind == 'r':   # four crenels
        for a in (0, math.pi / 2):
            bool_cut(ob, cutter('c', -0.3, -0.035, 0.90, 0.3, 0.035, 1.1, a))
    if kind == 'b':   # the mitre's slit
        c = cutter('c', -0.3, -0.018, 1.10, 0.3, 0.018, 1.45); c.rotation_euler = (0.6, 0, 0.7)
        bool_cut(ob, c)
    if kind == 'k':   # the cross
        wd, _ = plain('tmp', (1, 1, 1))
        v = box('cv', -0.045, -0.045, 1.53, 0.045, 0.045, 1.80, wd); h = box('ch', -0.12, -0.045, 1.64, 0.12, 0.045, 1.71, wd)
        ob = join([ob, v, h])
    if kind == 'n':
        ob = join([ob, knight_head('head')])
    ob.data.materials.clear(); ob.data.materials.append(M_WHITE)
    ob.hide_render = True; ob.location = (-50, -50, 0)
    return ob

TEMPLATES = {k: make_piece(k) for k in 'prbqkn'}

# ── room: table, floor, walls, clutter ──
table_m, TABLE = plain('table', (0.92, 0.92, 0.9), 0.5)
floor_m, FLOOR = plain('floor', (0.85, 0.83, 0.78), 0.3)
wall_m, WALL = plain('wall', (0.6, 0.75, 0.7), 0.9)
box('table', -6, -5, -0.75, 14, 13, -0.13, table_m)
box('floor', -80, -80, -12.2, 80, 80, -12, floor_m)
for k, (x0, y0, x1, y1) in enumerate([(-40, 40, 40, 41), (-40, -41, 40, -40), (40, -40, 41, 40), (-41, -40, -40, 40)]):
    box(f'wall{k}', x0, y0, -12, x1, y1, 30, wall_m)

CLUTTER = []
def new_clutter(rng):
    for o in CLUTTER: bpy.data.objects.remove(o, do_unlink=True)
    CLUTTER.clear()
    for k in range(rng.randint(4, 14)):
        m, bsdf = plain(f'cl{k}', (rng.random(), rng.random(), rng.random()), rng.uniform(0.2, 0.9))
        # outside the board and its frame, on the table or further away
        while True:
            x, y = rng.uniform(-14, 22), rng.uniform(-14, 26)
            if not (-2.5 < x < 10.5 and -2.5 < y < 10.5): break
        s = rng.uniform(0.4, 3.0); z0 = -0.13 if (-6 < x < 14 and -5 < y < 13) else -12
        h = rng.uniform(0.5, 6) if z0 > -1 else rng.uniform(3, 18)
        if rng.random() < 0.5:
            ob = box(f'cl{k}', x - s / 2, y - s / 2, z0, x + s / 2, y + s / 2, z0 + h, m)
        else:
            bpy.ops.mesh.primitive_cylinder_add(radius=s / 2, depth=h, location=(x, y, z0 + h / 2)); ob = bpy.context.object
            ob.data.materials.append(m)
        ob.rotation_euler.z = rng.uniform(0, math.pi)
        CLUTTER.append(ob)

# ── light and world ──
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
wn = world.node_tree.nodes; bg = wn['Background']
sun = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')))
area = link(bpy.data.objects.new('area', bpy.data.lights.new('area', 'AREA')))
lamp = link(bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'POINT')))

def jitter_ramp(ramp, rng, a, b, amt=0.06):
    s = 1 + rng.uniform(-amt, amt) * 2; h = rng.uniform(-amt, amt)
    for el, c in zip(ramp.color_ramp.elements, (a, b)):
        el.color = srgb(tuple(min(1, max(0, x * s + h * (1 if i == 0 else -0.5))) for i, x in enumerate(c)))

def new_light(rng):
    mode = rng.choices(['day', 'lamp', 'dim'], [0.6, 0.25, 0.15])[0]
    warm = rng.uniform(0, 1)
    bg.inputs['Color'].default_value = srgb((0.75 + 0.2 * warm, 0.75 + 0.1 * warm, 0.8 - 0.15 * warm))
    bg.inputs['Strength'].default_value = {'day': rng.uniform(0.4, 1.2), 'lamp': rng.uniform(0.05, 0.3), 'dim': rng.uniform(0.02, 0.1)}[mode]
    sun.data.energy = rng.uniform(0.5, 4) if mode == 'day' and rng.random() < 0.6 else 0
    sun.data.angle = rng.uniform(0.02, 0.4)
    sun.rotation_euler = (rng.uniform(0.2, 1.2), 0, rng.uniform(0, 2 * math.pi))
    area.data.energy = rng.uniform(200, 2500) if mode != 'dim' else rng.uniform(20, 200)
    area.data.size = rng.uniform(2, 10)
    a = rng.uniform(0, 2 * math.pi); area.location = (4 + 12 * math.cos(a), 4 + 12 * math.sin(a), rng.uniform(6, 16))
    area.rotation_euler = ((Vector((4, 4, 0)) - area.location).to_track_quat('-Z', 'Y').to_euler())
    lamp.data.energy = rng.uniform(300, 2000) if mode != 'day' else 0
    lamp.data.color = (1, 0.8, 0.55); lamp.data.shadow_soft_size = rng.uniform(0.1, 1)
    a = rng.uniform(0, 2 * math.pi); lamp.location = (4 + 9 * math.cos(a), 4 + 9 * math.sin(a), rng.uniform(5, 12))
    return mode

# ── camera ──
cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); scene.camera = cam
cam.data.sensor_fit = 'HORIZONTAL'; cam.data.sensor_width = 36

def new_camera(rng, W, H, grow=1.0):
    """A phone held by someone at the table: any side, 25-88 degrees up, the
    board filling most of the frame, a wide lens."""
    fpx = rng.uniform(0.33, 0.85) * max(W, H)
    cam.data.lens = fpx / W * 36
    elev = math.radians(rng.choices([rng.uniform(25, 50), rng.uniform(50, 75), rng.uniform(75, 89)], [0.45, 0.35, 0.2])[0])
    az = rng.uniform(0, 2 * math.pi)
    target = Vector((4 + rng.uniform(-0.8, 0.8), 4 + rng.uniform(-0.8, 0.8), 0))
    # distance so the board (with frame, ~9.6 wide) spans 55-95% of the short side
    dist = 9.6 * fpx / min(W, H) * 0.8 * grow
    loc = target + dist * Vector((math.cos(elev) * math.cos(az), math.cos(elev) * math.sin(az), math.sin(elev)))
    cam.location = loc
    q = (target - loc).to_track_quat('-Z', 'Y')
    cam.rotation_euler = q.to_euler()
    cam.rotation_euler.rotate_axis('Z', math.radians(rng.uniform(-8, 8)))   # a tilted hand
    return fpx

def corners_px(W, H, z=0):
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    out = []
    for p in [(0, 0, z), (8, 0, z), (8, 8, z), (0, 8, z)]:
        c = world_to_camera_view(scene, cam, Vector(p))
        out.append([c.x * W, (1 - c.y) * H])
    return out

# ── the positions ──
def load_fens():
    fens = []
    for f in sorted(glob.glob(os.path.join(REPO, 'puzzles', 'puzzles-*.json'))):
        try:
            for p in json.load(open(f, encoding='utf-8')): fens.append(p['fen'].split()[0])
        except Exception: pass
    return [f for f in fens if f not in TEST_FENS]

FENS = load_fens()

def random_fen(rng):
    """Mostly real game positions; sometimes one thinned out or crowded."""
    fen = rng.choice(FENS)
    rows = []
    for row in fen.split('/'):
        r = []
        for ch in row: r += ['.'] * int(ch) if ch.isdigit() else [ch]
        rows.append(r)
    if rng.random() < 0.25:   # drop a few non-king pieces
        for _ in range(rng.randint(1, 8)):
            i, j = rng.randrange(8), rng.randrange(8)
            if rows[i][j] not in 'kK': rows[i][j] = '.'
    return '/'.join(''.join(r) for r in rows).replace('........', '8'), rows

def fen_of(rows):
    out = []
    for r in rows:
        s, n = '', 0
        for ch in r:
            if ch == '.': n += 1
            else: s += (str(n) if n else '') + ch; n = 0
        out.append(s + (str(n) if n else ''))
    return '/'.join(out)

PIECES = []
def place(rows, rng):
    for o in PIECES: bpy.data.objects.remove(o, do_unlink=True)
    PIECES.clear()
    scale = rng.uniform(1.0, 1.15)
    for r in range(8):
        for f in range(8):
            ch = rows[r][f]
            if ch == '.': continue
            t = TEMPLATES[ch.lower()]
            ob = link(t.copy()); ob.hide_render = False
            ob.material_slots[0].link = 'OBJECT'   # the mesh is shared; the wood is per piece
            ob.material_slots[0].material = M_WHITE if ch.isupper() else M_BLACK
            ob.location = (f + 0.5 + rng.gauss(0, 0.06), (7 - r) + 0.5 + rng.gauss(0, 0.06), 0)
            if ch.lower() == 'n':   # knights face roughly the other side
                ob.rotation_euler.z = (0 if ch.isupper() else math.pi) + rng.gauss(0, 0.6)
            else:
                ob.rotation_euler.z = rng.uniform(0, 2 * math.pi)
            ob.scale = (scale,) * 3
            PIECES.append(ob)

# ── render settings ──
if ENGINE == 'cycles':
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = t; prefs.get_devices()
            for d in prefs.devices: d.use = True
            break
        except Exception: continue
    scene.cycles.device = 'GPU'; scene.cycles.samples = 24; scene.cycles.use_denoising = True
else:
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
    try: scene.eevee.taa_render_samples = 16
    except Exception: pass
scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 90

for n in range(FIRST, FIRST + COUNT):
    rng = random.Random(1000003 * n + 7)
    W, H = (900, 1200) if rng.random() < 0.75 else (1200, 900)
    scene.render.resolution_x, scene.render.resolution_y = W, H
    fen, rows = random_fen(rng)
    place(rows, rng)
    new_clutter(rng)
    mode = new_light(rng)
    jitter_ramp(R_WHITE, rng, (0.82, 0.60, 0.36), (0.70, 0.47, 0.24))
    jitter_ramp(R_BLACK, rng, (0.36, 0.15, 0.09), (0.22, 0.08, 0.05))
    jitter_ramp(R_LIGHT, rng, (0.93, 0.84, 0.64), (0.86, 0.74, 0.52), 0.04)
    jitter_ramp(R_DARK, rng, (0.55, 0.33, 0.18), (0.38, 0.20, 0.10), 0.04)
    TABLE.inputs['Base Color'].default_value = srgb(rng.choice([(0.92, 0.92, 0.9), (0.95, 0.95, 0.95), (0.6, 0.4, 0.25), (rng.random(), rng.random(), rng.random())]))
    WALL.inputs['Base Color'].default_value = srgb((rng.random(), rng.random(), rng.random()))
    # step back from close up until the whole board, and the tops of its
    # back-rank pieces, are in frame; then sometimes a little further
    st = rng.getstate(); grow = 1.0
    while True:
        rng.setstate(st); fpx = new_camera(rng, W, H, grow)
        pts = corners_px(W, H, z=0) + corners_px(W, H, z=1.9)
        if all(0.02 * W < x < 0.98 * W and 0.02 * H < y < 0.98 * H for x, y in pts) or grow > 4: break
        grow *= 1.04
    rng.setstate(st); fpx = new_camera(rng, W, H, grow * rng.choice([1, 1, 1.05, 1.15, 1.3]))
    scene.view_settings.exposure = {'day': 0, 'lamp': 0, 'dim': -1.0}[mode] + rng.uniform(-0.6, 0.6)
    name = f'r{n:05d}'
    scene.render.filepath = os.path.join(OUTDIR, name + '.jpg')
    bpy.ops.render.render(write_still=True)
    json.dump({'fen': fen_of(rows), 'corners': corners_px(W, H), 'f': fpx, 'w': W, 'h': H, 'light': mode},
              open(os.path.join(OUTDIR, name + '.json'), 'w'))
    print('RENDERED', name, flush=True)
