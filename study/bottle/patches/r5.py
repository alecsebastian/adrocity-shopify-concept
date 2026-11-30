# Round 5 patch: opaque flaked sauce, gradient softboxes, base bounce light.
p = 'study/bottle/bottle.py'
s = open(p, encoding='utf-8').read()


def rep(a, b):
    global s
    assert a in s, a[:70]
    s = s.replace(a, b)


a = s.index("# sauce: saturated red body (SSS) with seeds and dark specks layered on the surface")
b = s.index("sauce.data.materials.append(ms)")
SAUCE = r'''# sauce: opaque red puree. Mottled pulp, irregular orange flakes of mixed size, fine dark seeds.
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
'''
s = s[:a] + SAUCE + s[b:]

SOFTBOX = r'''def softbox(name, loc, w, h, strength, target=(0, 0, 0.1)):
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
'''
rep("area('StripL',", SOFTBOX + "area('StripL',")
rep("area('Card', L.get('card_loc', (-0.5, -0.85, 0.2)), (0.45, 1.0), L.get('card_w', 10))", "")
rep("(0.06, 0.8), L.get('strip_w', 2), target=(0, 0, 0.1))\narea('StripR'", "(0.06, 0.8), L.get('strip_w', 0.5), target=(0, 0, 0.1))\narea('StripR'")
rep("area('StripR', L.get('stripR', (0.45, 0.25, 0.12)), (0.06, 0.8), L.get('strip_w', 2), target=(0, 0, 0.1))",
    "area('StripR', L.get('stripR', (0.45, 0.25, 0.12)), (0.06, 0.8), L.get('strip_w', 0.5), target=(0, 0, 0.1))")
rep("bd = area('Backdrop',",
    "area('Bounce', L.get('bounce_loc', (0.0, -0.55, 0.012)), (0.5, 0.06), L.get('bounce_w', 18), glossy=False, target=(0, 0, 0.012))\nbd = area('Backdrop',")
open(p, 'w', encoding='utf-8').write(s)
print('patched')
