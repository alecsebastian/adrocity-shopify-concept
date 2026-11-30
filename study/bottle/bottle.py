"""
Ironbow Red Shift: Blender (Cycles) study of the hero bottle against references/bottle/red-shift-front.png.

Run:  blender -b -P study/bottle/bottle.py -- <params.json> <out.png>

Everything is generated: the glass is a revolved closed profile (outer + inner wall) taken from
the master's measured silhouette, the sauce is an inner volume, the wax is metaballs (cap, skirt,
drips) converted to mesh, label and band use textures painted in real type by the dev pages.
Units are metres; the profile is authored in reference-image pixels (k converts).
"""
import bpy, bmesh, json, math, sys, os
from mathutils import Vector, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
P = json.load(open(argv[0])) if argv else {}
OUT = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.abspath('render.png')
ROOT = os.path.dirname(os.path.abspath(__file__))
def p(key, default):
    return P.get(key, default)

# reference pixels -> metres. Body diameter 274 px = 50 mm. Base sits at image y = BASE_Y.
K = 0.050 / 274.0
BASE_Y = 1168.0
def Y(y_img):  # image row -> height above base
    return (BASE_Y - y_img) * K
def R(px):
    return px * K

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- helpers
def principled(name, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    for k, v in kw.items():
        if k in b.inputs:
            b.inputs[k].default_value = v
    return m, b

def srgb(h, a=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, a)

def revolve(name, prof, steps=192, close_axis=True):
    """prof: list of (r, z). Spins a polyline 360 degrees around Z."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0.0, z)) for r, z in prof]
    for i in range(len(verts) - 1):
        bm.edges.new((verts[i], verts[i + 1]))
    geom = list(bm.verts) + list(bm.edges)
    bmesh.ops.spin(bm, geom=geom, cent=(0, 0, 0), axis=(0, 0, 1), dvec=(0, 0, 0),
                   angle=math.tau, steps=steps, use_merge=True, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    for f in me.polygons:
        f.use_smooth = True
    return ob

def smooth_by_angle(ob, deg=40):
    try:
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(deg))
        ob.select_set(False)
    except Exception:
        pass

# ---------------------------------------------------------------- glass profile (from the master)
# (image row, half-width px) measured from red-shift-front.png
OUTER = p('outer', [
    [1168, 0], [1168, 116], [1165, 130], [1158, 135.5], [1146, 137],
    [700, 137], [690, 136.5], [680, 133.5], [660, 133], [640, 131], [620, 126], [600, 116],
    [580, 103], [560, 90], [540, 79], [520, 70], [500, 66], [480, 63], [460, 61.5],
    [440, 59.5], [420, 59], [400, 58], [330, 57], [205, 56], [195, 61], [186, 61], [180, 57], [176, 52],
])
WALL = p('wall_px', 8)        # body wall
NECK_WALL = p('neck_wall_px', 7)
BASE_THICK = p('base_px', 58)  # thick glass base, visible under the label in the master

outer = [(R(r), Y(y)) for y, r in OUTER]
inner = []
def wall_at(y):
    t = min(1.0, max(0.0, (y - 480) / 200.0))
    t = t * t * (3 - 2 * t)
    return NECK_WALL + (WALL - NECK_WALL) * t
for y, r in reversed(OUTER[4:-3]):
    inner.append((R(max(1.0, r - wall_at(y))), Y(y)))
inner_bottom = Y(BASE_Y - BASE_THICK)
inner = [(R(52), Y(176))] + inner
inner += [(R(137 - WALL - 6), inner_bottom + R(5)), (R(137 - WALL - 14), inner_bottom), (0.0, inner_bottom + R(3))]
glass = revolve('Glass', outer + inner)
smooth_by_angle(glass, 50)

# ---------------------------------------------------------------- sauce
FILL_Y = p('fill_y', 322)
gap = R(0.12)  # hairline air gap: overlapping dielectrics make Cycles draw seams
sp = [(0.0, inner_bottom + R(3) + gap), (R(137 - WALL - 14) - gap, inner_bottom + gap)]
for y, r in reversed(OUTER[4:-3]):
    if y < FILL_Y:
        continue
    sp.append((R(max(1.0, r - wall_at(y))) - gap, Y(y)))
rf = R(57 - NECK_WALL) - gap
sp = [pt for pt in sp if pt[1] < Y(FILL_Y)]
sp += [(rf, Y(FILL_Y) - R(2)), (rf - R(3), Y(FILL_Y)), (0.0, Y(FILL_Y) - R(1.5))]
sauce = revolve('Sauce', sp, steps=128)

# ---------------------------------------------------------------- label (300 degree wrap) + neck band
def band(name, r, z0, z1, arc_deg, steps=256):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    a0 = math.radians(-arc_deg / 2) - math.pi / 2  # centred on -Y (towards camera)
    cols = []
    for i in range(steps + 1):
        a = a0 + math.radians(arc_deg) * i / steps
        cols.append((bm.verts.new((r * math.cos(a), r * math.sin(a), z0)), bm.verts.new((r * math.cos(a), r * math.sin(a), z1)), i / steps))
    for i in range(steps):
        b0, t0, u0 = cols[i]
        b1, t1, u1 = cols[i + 1]
        f = bm.faces.new((b0, b1, t1, t0))
        for loop, (u, v) in zip(f.loops, ((u0, 0), (u1, 0), (u1, 1), (u0, 1))):
            loop[uv].uv = (u, v)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    for f in me.polygons:
        f.use_smooth = True
    # make normals face outward
    me.flip_normals() if False else None
    return ob

LABEL_TOP, LABEL_BOT = p('label_top', 700), p('label_bot', 1092)
label = band('Label', R(137) + 0.00035, Y(LABEL_BOT), Y(LABEL_TOP), p('label_arc', 300))
label.visible_shadow = False
BAND_TOP, BAND_BOT = p('band_top', 284), p('band_bot', 309)
neckband = band('NeckBand', R(57) + 0.0003, Y(BAND_BOT), Y(BAND_TOP), 359.9, 192)

# ---------------------------------------------------------------- wax (metaballs)
mb = bpy.data.metaballs.new('WaxMB')
mb.resolution = p('mb_res', 0.00045)
mb.render_resolution = p('mb_res', 0.00045)
mb.threshold = 0.6
STIFF = 8.0
VIS = 0.76  # visible radius / influence radius at this stiffness and threshold

def capsule(x, y, z0, z1, rv):
    e = mb.elements.new(type='CAPSULE')
    e.co = (x, y, (z0 + z1) / 2)
    e.radius = rv / VIS
    e.size_x = max(1e-5, (z1 - z0) / 2)
    e.rotation = Quaternion((0, 1, 0), math.pi / 2)
    e.stiffness = STIFF

def ball(x, y, z, rv, sx=1, sy=1, sz=1):
    e = mb.elements.new(type='ELLIPSOID')
    e.co = (x, y, z)
    e.radius = rv / VIS
    e.size_x, e.size_y, e.size_z = sx, sy, sz
    e.stiffness = STIFF

W = p('wax', {})
# cap + skirt as a revolved profile measured from the master (image row, half-width px)
CAP = W.get('cap', [
    [70, 0], [70.5, 30], [71.5, 48], [73, 56], [75.5, 62], [80, 67], [88, 71.5], [100, 74.5], [120, 75.5],
    [140, 76], [155, 77.5], [166, 78], [175, 76], [183, 72], [190, 68], [198, 66], [215, 65.5], [235, 65.5],
    [244, 64.5], [250, 62], [254, 59], [256, 57]])
cap_prof = [(R(r), Y(y)) for y, r in CAP]
capmesh = revolve('WaxCap', cap_prof, steps=192)
skirt_bot = Y(W.get('skirt_bot', 248))
# drips: lofted tubes hugging the neck, tapering, swelling into a rounded bulb
drip_bm = bmesh.new()
NECK_R = R(57)
for d in W.get('drips', [
    {'deg': -62, 'end': 436, 'w': 8.5, 'bulb': 18.5},
    {'deg': -15, 'end': 282, 'w': 8, 'bulb': 11.5},
    {'deg': 33, 'end': 296, 'w': 8.5, 'bulb': 12.5},
    {'deg': 150, 'end': 300, 'w': 7, 'bulb': 9},
    {'deg': -140, 'end': 290, 'w': 7, 'bulb': 9},
]):
    A = math.radians(d['deg']) - math.pi / 2  # 0 deg faces the camera
    rad = Vector((math.cos(A), math.sin(A), 0))
    tan = Vector((-math.sin(A), math.cos(A), 0))
    z_top = skirt_bot + R(14)
    z_end = Y(d['end'])
    w0, wb = R(d['w']), R(d['bulb'])
    SEG, RING = 26, 18
    rings = []
    length = z_top - z_end
    for i in range(SEG + 1):
        t = i / SEG
        z = z_top - (length - wb) * t
        w = w0 * (1 - 0.18 * t) * (1 + 0.55 * max(0.0, 1 - t / 0.18) ** 2)  # fillet where it leaves the skirt
        sw = max(0.0, (t - 0.7) / 0.3)
        w = w + (wb - w) * sw * sw
        rings.append((z, w))
    # bulb cap: shrink rings on a sphere below the last ring
    zl, wl = rings[-1]
    for j in range(1, 7):
        ang = (j / 6) * (math.pi / 2)
        rings.append((zl - wl * math.sin(ang) * 1.1, wl * math.cos(ang) + 1e-6))
    prev = None
    first_ring = None
    for z, w in rings:
        depth = w * 0.85
        wob = math.sin((z - z_end) / R(38) + d['deg']) * R(3.5) * min(1.0, (z_top - z) / R(30))
        c = rad * (NECK_R + depth * 0.85) + tan * wob + Vector((0, 0, z))
        ring = []
        for k in range(RING):
            th = k / RING * math.tau
            v = c + tan * (math.cos(th) * w) + rad * (math.sin(th) * depth)
            ring.append(drip_bm.verts.new(v))
        if prev:
            for k in range(RING):
                drip_bm.faces.new((prev[k], prev[(k + 1) % RING], ring[(k + 1) % RING], ring[k]))
        else:
            first_ring = ring
        prev = ring
    drip_bm.faces.new(list(reversed(first_ring)))
bmesh.ops.recalc_face_normals(drip_bm, faces=drip_bm.faces)
drip_me = bpy.data.meshes.new('WaxDrips')
drip_bm.to_mesh(drip_me)
drip_bm.free()
wax = bpy.data.objects.new('WaxDrips', drip_me)
scene.collection.objects.link(wax)
for f in drip_me.polygons:
    f.use_smooth = True
sub = wax.modifiers.new('sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
smooth_by_angle(capmesh, 60)

# ---------------------------------------------------------------- materials
M = p('mat', {})
# glass
mg, bg_ = principled('Glass', **{'Base Color': (1, 1, 1, 1), 'Roughness': M.get('glass_rough', 0.015), 'IOR': 1.47,
                                 'Transmission Weight': 1.0, 'Specular IOR Level': 0.5})
# let shadow rays pass so light reaches the sauce (caustics are off); camera rays still refract
_nt = mg.node_tree
_lp = _nt.nodes.new('ShaderNodeLightPath')
_tr = _nt.nodes.new('ShaderNodeBsdfTransparent')
_mx = _nt.nodes.new('ShaderNodeMixShader')
_out = _nt.nodes['Material Output']
_nt.links.new(_lp.outputs['Is Shadow Ray'], _mx.inputs[0])
_nt.links.new(bg_.outputs['BSDF'], _mx.inputs[1])
_nt.links.new(_tr.outputs['BSDF'], _mx.inputs[2])
_nt.links.new(_mx.outputs['Shader'], _out.inputs['Surface'])
glass.data.materials.append(mg)

# sauce: opaque red puree. Mottled pulp, irregular orange flakes of mixed size, fine dark seeds.
ms, bs = principled('Sauce', **{'Base Color': srgb('#7E1A0C'), 'Roughness': 0.34,
                                'Subsurface Weight': M.get('sauce_sss', 0.7), 'Subsurface Radius': (1.0, 0.12, 0.05),
                                'Subsurface Scale': M.get('sauce_sss_scale', 0.0009), 'IOR': 1.36})
nt = ms.node_tree
out = nt.nodes['Material Output']
tc = nt.nodes.new('ShaderNodeTexCoord')


def noise(scale, detail=4, rough=0.6, vec=None):
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    nt.links.new(vec if vec is not None else tc.outputs['Object'], n.inputs['Vector'])
    return n


def warped(strength):
    # domain warp: object coords + (noise colour - 0.5) * strength, so voronoi cells become irregular flakes
    nz = noise(380.0, 3)
    sub = nt.nodes.new('ShaderNodeVectorMath'); sub.operation = 'SUBTRACT'
    sub.inputs[1].default_value = (0.5, 0.5, 0.5)
    nt.links.new(nz.outputs['Color'], sub.inputs[0])
    sc = nt.nodes.new('ShaderNodeVectorMath'); sc.operation = 'SCALE'
    sc.inputs['Scale'].default_value = strength
    nt.links.new(sub.outputs['Vector'], sc.inputs[0])
    add = nt.nodes.new('ShaderNodeVectorMath'); add.operation = 'ADD'
    nt.links.new(tc.outputs['Object'], add.inputs[0])
    nt.links.new(sc.outputs['Vector'], add.inputs[1])
    return add.outputs['Vector']


def flakes(scale, size, var, keep, vec):
    v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = scale
    nt.links.new(vec, v.inputs['Vector'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(v.outputs['Color'], sep.inputs['Color'])
    thr = nt.nodes.new('ShaderNodeMath'); thr.operation = 'MULTIPLY_ADD'
    nt.links.new(sep.outputs[0], thr.inputs[0]); thr.inputs[1].default_value = var; thr.inputs[2].default_value = size
    gate = nt.nodes.new('ShaderNodeMath'); gate.operation = 'GREATER_THAN'; gate.inputs[1].default_value = keep
    nt.links.new(sep.outputs[1], gate.inputs[0])
    lt = nt.nodes.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'
    nt.links.new(v.outputs['Distance'], lt.inputs[0]); nt.links.new(thr.outputs['Value'], lt.inputs[1])
    m = nt.nodes.new('ShaderNodeMath'); m.operation = 'MULTIPLY'
    nt.links.new(lt.outputs['Value'], m.inputs[0]); nt.links.new(gate.outputs['Value'], m.inputs[1])
    return m.outputs['Value']


wv = warped(M.get('warp', 0.0016))
orange = flakes(M.get('flake_scale', 420.0), 0.05, 0.16, M.get('flake_keep', 0.45), wv)
seeds = flakes(M.get('seed_scale', 900.0), 0.06, 0.1, 0.5, tc.outputs['Object'])
pulp = noise(110.0, 6, 0.65)
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position = 0.35; ramp.color_ramp.elements[0].color = srgb('#5C1008')
ramp.color_ramp.elements[1].position = 0.68; ramp.color_ramp.elements[1].color = srgb('#9C2612')
nt.links.new(pulp.outputs['Fac'], ramp.inputs['Fac'])
lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.3
edge = nt.nodes.new('ShaderNodeMix'); edge.data_type = 'RGBA'
nt.links.new(ramp.outputs['Color'], edge.inputs['A']); edge.inputs['B'].default_value = srgb('#360703')
nt.links.new(lw.outputs['Facing'], edge.inputs['Factor'])
nt.links.new(edge.outputs['Result'], bs.inputs['Base Color'])
flake_b = nt.nodes.new('ShaderNodeBsdfPrincipled')
flake_b.inputs['Base Color'].default_value = srgb('#C9561F'); flake_b.inputs['Roughness'].default_value = 0.4
seed_b = nt.nodes.new('ShaderNodeBsdfPrincipled')
seed_b.inputs['Base Color'].default_value = srgb('#1E0603'); seed_b.inputs['Roughness'].default_value = 0.35
m1 = nt.nodes.new('ShaderNodeMixShader'); m2 = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(orange, m1.inputs[0]); nt.links.new(bs.outputs['BSDF'], m1.inputs[1]); nt.links.new(flake_b.outputs['BSDF'], m1.inputs[2])
nt.links.new(seeds, m2.inputs[0]); nt.links.new(m1.outputs['Shader'], m2.inputs[1]); nt.links.new(seed_b.outputs['BSDF'], m2.inputs[2])
nt.links.new(m2.outputs['Shader'], out.inputs['Surface'])
bn = noise(600.0, 4)
bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.2; bp.inputs['Distance'].default_value = 0.0001
nt.links.new(bn.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], bs.inputs['Normal'])
sauce.data.materials.append(ms)

# wax: muted terracotta, satin
mw, bw = principled('Wax', **{'Base Color': srgb(M.get('wax', '#B4492F')), 'Roughness': M.get('wax_rough', 0.42),
                              'Subsurface Weight': M.get('wax_sss', 0.35), 'Subsurface Radius': (1.0, 0.4, 0.25),
                              'Subsurface Scale': 0.002, 'Sheen Weight': 0.15})
wax.data.materials.append(mw)
capmesh.data.materials.append(mw)

def textured(name, path, rough, bump=0.0):
    m, b = principled(name, **{'Roughness': rough, 'Specular IOR Level': 0.35})
    nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(path)
    t.interpolation = 'Cubic'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1800.0; n.inputs['Detail'].default_value = 8
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.00005
        nt.links.new(n.outputs['Fac'], bp.inputs['Height'])
        nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m

label.data.materials.append(textured('Label', os.path.join(ROOT, 'tex', 'label.png'), 0.78, 0.6))
neckband.data.materials.append(textured('Band', os.path.join(ROOT, 'tex', 'band.png'), 0.55, 0.1))

# ---------------------------------------------------------------- studio: cream sweep, soft key, fill, strips
BG = M.get('bg', '#ECE9E1')
sweep_me = bpy.data.meshes.new('Sweep')
bm = bmesh.new()
rows = []
for i in range(40):
    t = i / 39
    # floor running back, curving up into a wall
    a = t * math.pi / 2
    y = 0.15 + math.sin(a) * 0.5
    z = 0.5 - math.cos(a) * 0.5
    if t == 0:
        pass
    rows.append((y, z))
rows = [(-3.0, 0.0)] + [(y + 0.6, z) for (y, z) in rows] + [(1.25, 2.5)]
verts = []
for (y, z) in rows:
    verts.append((bm.verts.new((-2.5, y, z)), bm.verts.new((2.5, y, z))))
for i in range(len(verts) - 1):
    bm.faces.new((verts[i][0], verts[i][1], verts[i + 1][1], verts[i + 1][0]))
bm.to_mesh(sweep_me); bm.free()
sweep = bpy.data.objects.new('Sweep', sweep_me)
scene.collection.objects.link(sweep)
for f in sweep_me.polygons:
    f.use_smooth = True
mbg, bbg = principled('Backdrop', **{'Base Color': srgb(BG), 'Roughness': 1.0, 'Specular IOR Level': 0.0})
sweep.data.materials.append(mbg)
sweep.visible_glossy = False

L = p('lights', {})
def area(name, loc, size, power, color=(1, 0.985, 0.965), shape='RECTANGLE', target=(0, 0, 0.1), glossy=True):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = shape
    ld.size, ld.size_y = size
    ld.energy = power
    ld.color = color
    o = bpy.data.objects.new(name, ld)
    o.location = loc
    scene.collection.objects.link(o)
    d = Vector(target) - Vector(loc)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    o.visible_glossy = glossy
    return o

area('Key', L.get('key_loc', (-0.9, -1.0, 0.75)), L.get('key_size', (0.9, 1.2)), L.get('key_w', 60), glossy=False)
area('Fill', L.get('fill_loc', (1.0, -0.9, 0.35)), L.get('fill_size', (1.0, 1.0)), L.get('fill_w', 25), glossy=False)
area('Top', (0.0, -0.1, 1.1), (0.8, 0.8), L.get('top_w', 20), glossy=False)
# thin strips behind/beside for glass edges
def softbox(name, loc, w, h, strength, target=(0, 0, 0.1)):
    """Emissive panel with a soft quadratic falloff to its edges, seen only in reflections."""
    me = bpy.data.meshes.new(name)
    bm2 = bmesh.new()
    vs = [bm2.verts.new((x * w / 2, y * h / 2, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = bm2.faces.new(vs)
    uvl = bm2.loops.layers.uv.new()
    for loop, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uvl].uv = uv
    bm2.to_mesh(me); bm2.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.location = loc
    d = Vector(target) - Vector(loc)
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt2 = m.node_tree
    for n in list(nt2.nodes):
        if n.type != 'OUTPUT_MATERIAL':
            nt2.nodes.remove(n)
    tc2 = nt2.nodes.new('ShaderNodeTexCoord')
    mp = nt2.nodes.new('ShaderNodeMapping')
    mp.inputs['Location'].default_value = (-1.0, -1.0, 0)
    mp.inputs['Scale'].default_value = (2.0, 2.0, 1)
    nt2.links.new(tc2.outputs['UV'], mp.inputs['Vector'])
    g = nt2.nodes.new('ShaderNodeTexGradient'); g.gradient_type = 'QUADRATIC_SPHERE'
    nt2.links.new(mp.outputs['Vector'], g.inputs['Vector'])
    em = nt2.nodes.new('ShaderNodeEmission')
    mul = nt2.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = strength
    nt2.links.new(g.outputs['Fac'], mul.inputs[0]); nt2.links.new(mul.outputs['Value'], em.inputs['Strength'])
    nt2.links.new(em.outputs['Emission'], nt2.nodes['Material Output'].inputs['Surface'])
    me.materials.append(m)
    o.visible_camera = False
    o.visible_diffuse = False
    o.visible_shadow = False
    return o


softbox('SoftL', L.get('softL', (-0.55, -0.75, 0.22)), 0.32, 1.3, L.get('softL_w', 3.2))
softbox('SoftR', L.get('softR', (0.7, -0.45, 0.25)), 0.5, 1.2, L.get('softR_w', 1.2))
area('StripL', L.get('stripL', (-0.45, 0.25, 0.12)), (0.06, 0.8), L.get('strip_w', 0.5), target=(0, 0, 0.1))
area('StripR', L.get('stripR', (0.45, 0.25, 0.12)), (0.06, 0.8), L.get('strip_w', 0.5), target=(0, 0, 0.1))
# soft front card, catches as the long vertical highlight on the glass


area('Bounce', L.get('bounce_loc', (0.0, -0.55, 0.012)), (0.5, 0.06), L.get('bounce_w', 3), glossy=False, target=(0, 0, 0.012))
bd = area('Backdrop', (0.0, 0.35, 1.3), (2.6, 1.2), L.get('bg_w', 70), glossy=False, target=(0, 1.6, 0.5))
bd.visible_camera = False
world = bpy.data.worlds.new('World')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = srgb('#EEEBE4')
world.node_tree.nodes['Background'].inputs['Strength'].default_value = L.get('world', 0.25)

# ---------------------------------------------------------------- camera (framed like the master)
C = p('cam', {})
target_z = Y(600)  # image centre row
dist = C.get('dist', 1.4)
elev = math.radians(C.get('elev_deg', 3.5))
cam_d = bpy.data.cameras.new('Cam')
cam_d.sensor_fit = 'VERTICAL'
cam_d.sensor_height = 24
view_h = (1200 / 1.0) * K  # full frame height in metres at the bottle
cam_d.lens = dist * 24 / view_h * 1000 / 1000
cam_d.lens = (dist * 24.0) / (view_h)  # mm, since sensor is mm and dist/view_h is unitless
cam = bpy.data.objects.new('Cam', cam_d)
cam.location = (C.get('x', 0.0), -dist * math.cos(elev), target_z + dist * math.sin(elev))
scene.collection.objects.link(cam)
d = Vector((0, 0, target_z)) - cam.location
cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
# the master's bottle is centred at x = 448 px of 896
scene.camera = cam

# ---------------------------------------------------------------- render
scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'CPU'
cy.samples = p('samples', 160)
cy.use_denoising = True
try:
    cy.denoiser = 'OPENIMAGEDENOISE'
except Exception:
    pass
cy.max_bounces = 16
cy.transmission_bounces = 16
cy.transparent_max_bounces = 16
cy.glossy_bounces = 8
cy.diffuse_bounces = 4
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.blur_glossy = 0.5
scene.render.resolution_x = p('w', 896)
scene.render.resolution_y = p('h', 1200)
scene.render.resolution_percentage = p('pct', 100)
scene.view_settings.view_transform = p('view', 'Standard')
try:
    scene.view_settings.look = p('look', 'None')
except Exception:
    pass
scene.view_settings.exposure = p('exposure', -2.3)
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('RENDERED', OUT)
