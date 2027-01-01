# The pictures of data/flagship.ts, made with Blender 5.3: public/images/projects/flagship-{a,b,c}.webp (1200 x 800, 56 samples).
# blender -b --factory-startup -P scripts/flagship-pictures.py -- <a|b|c> 1200 56 <out.png>   then save as WebP, quality 84
import bpy, math, random, sys
from mathutils import Vector
which, width, samples, out = sys.argv[sys.argv.index("--") + 1:]; width, samples = int(width), int(samples)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

def mat(name, color, metal=0., rough=.5, emit=0., alpha=1., trans=0., coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); i = n.inputs
    i["Base Color"].default_value = (*color, 1); i["Metallic"].default_value = metal; i["Roughness"].default_value = rough; i["Alpha"].default_value = alpha
    i["Transmission Weight"].default_value = trans; i["Coat Weight"].default_value = coat
    if emit: i["Emission Color"].default_value = (*color, 1); i["Emission Strength"].default_value = emit
    return m
NAVY = mat("navy", (.012, .026, .075), rough=.38, coat=.3); BLACK = mat("black", (.012, .013, .016), rough=.42, coat=.15)
SILVER = mat("silver", (.78, .8, .84), 1, .22); GOLD = mat("gold", (.83, .55, .16), 1, .25); BLUE = mat("blue", (.09, .2, .55), .6, .3)
LIVE = mat("live", (1., .62, .12), emit=5.); ICE = mat("ice", (.45, .62, 1.), emit=2.2); WHITE = mat("print", (.62, .65, .7), 0, .5)

def steel():
    m = mat("steel", (.5, .53, .58), 1, .32); t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    co, mp, no, rp = (t.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeTexNoise", "ShaderNodeMapRange"))
    mp.inputs["Scale"].default_value = (.6, 60, 1); no.inputs["Scale"].default_value = 3; no.inputs["Detail"].default_value = 6
    rp.inputs["To Min"].default_value = .22; rp.inputs["To Max"].default_value = .42
    t.links.new(co.outputs["Object"], mp.inputs[0]); t.links.new(mp.outputs[0], no.inputs["Vector"]); t.links.new(no.outputs[0], rp.inputs["Value"]); t.links.new(rp.outputs[0], b.inputs["Roughness"])
    return m

def box(x0, y0, z0, x1, y1, z1, m, bevel=0.):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object
    o.scale = (x1 - x0, y1 - y0, z1 - z0); bpy.ops.object.transform_apply(location=False, rotation=False); o.data.materials.append(m)
    if bevel: b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 3
    return o
def boxes(rects, m, name):
    """Many flat boxes as one mesh: (x0, y0, x1, y1, z0, z1)"""
    v, f = [], []
    for x0, y0, x1, y1, z0, z1 in rects:
        k = len(v); v += [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        f += [[k + i for i in q] for q in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    d = bpy.data.meshes.new(name); d.from_pydata(v, [], f); d.materials.append(m); o = bpy.data.objects.new(name, d); S.collection.objects.link(o); return o
def light(at, to, size, power, color=(1, 1, 1)):
    d = bpy.data.lights.new("l", "AREA"); d.size = size; d.energy = power; d.color = color; o = bpy.data.objects.new("l", d); S.collection.objects.link(o)
    o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
def camera(at, to, lens, focus=None):
    d = bpy.data.cameras.new("c"); d.lens = lens; o = bpy.data.objects.new("c", d); S.collection.objects.link(o); S.camera = o
    o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    if focus: d.dof.use_dof = True; d.dof.focus_distance = (Vector(focus) - Vector(at)).length; d.dof.aperture_fstop = 5.6

w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = (.115, .135, .18, 1); bg.inputs[1].default_value = 1.
bpy.ops.mesh.primitive_plane_add(size=80); bpy.context.object.data.materials.append(steel())

def routes(n, size, pitch, width, z, h, along, keep=.75):
    """Wires of one layer: runs along x or y on a pitch, with gaps, as a router leaves them"""
    r = []
    for i in range(n):
        p = -size / 2 + pitch * (i + .5); at = -size / 2 + random.random() * .5
        while at < size / 2 - .15:
            end = min(size / 2, at + .3 + random.random() ** 2 * 2.4)
            if random.random() < keep: r.append((at, p - width / 2, end, p + width / 2, z, z + h) if along == "x" else (p - width / 2, at, p + width / 2, end, z, z + h))
            at = end + .08 + random.random() * .4
    return r

if which == "a":
    box(-2.3, -2.3, 0, 2.3, 2.3, .34, BLACK, .05)
    for side in range(4):
        for i in range(9):
            p = -1.84 + .46 * i; c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][side]
            x, y = c * 2.45 - s * p, s * 2.45 + c * p; dx, dy = (.2, .09) if c else (.09, .2); box(x - dx, y - dy, .02, x + dx, y + dy, .1, SILVER, .02)
    box(-1.75, -1.75, .34, 1.75, 1.75, .4, NAVY, .02)
    glass = mat("glass", (.5, .62, .85), rough=.05, alpha=.13)
    layers = [(.43, "cells"), (1.15, "x"), (1.95, "y"), (2.85, "x2")]
    for z, kind in layers:
        if kind != "cells": box(-1.75, -1.75, z - .035, 1.75, 1.75, z - .005, glass); boxes([(-1.75, -1.75, 1.75, -1.72, z - .04, z + .01), (-1.75, 1.72, 1.75, 1.75, z - .04, z + .01), (-1.75, -1.75, -1.72, 1.75, z - .04, z + .01), (1.72, -1.75, 1.75, 1.75, z - .04, z + .01)], ICE, "rim")
        if kind == "cells":
            r, b = [], []
            for row in range(15):
                x = -1.6
                while x < 1.5:
                    wd = random.choice([.08, .12, .18, .26]); y = -1.6 + row * .215
                    (r if random.random() < .6 else b).append((x, y, min(1.6, x + wd - .025), y + .17, z - .03, z + .02)); x += wd
            boxes(r, BLUE, "cells"); boxes(b, SILVER, "cells2")
        if kind == "x": boxes(routes(30, 3.3, .11, .045, z, .04, "x"), BLUE, "m1")
        if kind == "y": boxes(routes(22, 3.3, .15, .06, z, .05, "y", .7), SILVER, "m2")
        if kind == "x2": boxes(routes(13, 3.3, .25, .1, z, .06, "x", .8), GOLD, "m3"); boxes([(-1.45, -.32, 1.3, -.24, z + .05, z + .1), (1.22, -.32, 1.3, 1.1, z + .05, z + .1)], LIVE, "live")
    boxes([(x, y, x + .05, y + .05, .45, 2.85) for x, y in [(random.uniform(-1.5, 1.5), random.uniform(-1.5, 1.5)) for _ in range(16)]], mat("via", (1, .7, .3), emit=1.2, alpha=.5), "vias")
    camera((6.6, -7.6, 6.2), (.1, 0, 1.3), 46); light((-6, -3, 9), (0, 0, 1), 6, 1100); light((7, 5, 6), (0, 0, 1), 4, 700, (.8, .88, 1)); light((3, -9, 4), (0, 0, 1), 3, 260)

if which == "b":
    hz = lambda x, y: .85 + .42 * math.sin(x * .62 + .5) + .3 * math.cos(y * .7 - .4)
    n, sx, sy = 70, 9.2, 6.6; v = [(-sx / 2 + sx * i / n, -sy / 2 + sy * j / n) for j in range(n + 1) for i in range(n + 1)]
    d = bpy.data.meshes.new("skin"); d.from_pydata([(x, y, hz(x, y)) for x, y in v], [], [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]); d.materials.append(NAVY)
    for p in d.polygons: p.use_smooth = True
    o = bpy.data.objects.new("skin", d); S.collection.objects.link(o); m = o.modifiers.new("t", "SOLIDIFY"); m.thickness = .07
    nx, ny = 6, 5; spot = {(i, j): (-sx / 2 + sx * (i + .5) / nx + (.28 if j % 2 else -.28) * .6, -sy / 2 + sy * (j + .5) / ny) for i in range(nx) for j in range(ny)}
    def wire(a, b, m, r):
        c = bpy.data.curves.new("w", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 2; s = c.splines.new("POLY"); k = 26; s.points.add(k)
        for t in range(k + 1):
            x, y = (a[i] + (b[i] - a[i]) * t / k for i in (0, 1)); s.points[t].co = (x, y, hz(x, y) + .012, 1)
        c.materials.append(m); S.collection.objects.link(bpy.data.objects.new("w", c))
    start = (3, 2); far = lambda p: abs(p[0] - start[0]) + abs(p[1] - start[1])
    for (i, j), at in spot.items():
        for q in ((i + 1, j), (i, j + 1)):
            if q in spot:
                hot = max(far((i, j)), far(q)) <= 2
                for off in (-.07, 0, .07):
                    dx, dy = (0, off) if q[1] == j else (off, 0); wire((at[0] + dx, at[1] + dy), (spot[q][0] + dx, spot[q][1] + dy), LIVE if hot and off == 0 else GOLD, .016 if hot and off == 0 else .013)
        z = hz(*at); nrm = Vector((-(hz(at[0] + .01, at[1]) - hz(at[0] - .01, at[1])) / .02, -(hz(at[0], at[1] + .01) - hz(at[0], at[1] - .01)) / .02, 1)).normalized(); rot = nrm.to_track_quat("Z", "Y").to_euler()
        parts = [box(-.36, -.3, .05, .36, .3, .2, BLACK, .025)] + [box(-.3 + .15 * k - .028, s * .37 - .06, .02, -.3 + .15 * k + .028, s * .37 + .06, .07, SILVER) for k in range(5) for s in (-1, 1)]
        ring = 2 - far((i, j))
        if ring >= 0: parts.append(box(-.2, -.15, .2, .2, .15, .206, mat("lit", (1, .62, .12), emit=[.8, 2.2, 6][ring])))
        else: parts.append(box(-.2, -.02, .2, .05, .02, .203, WHITE))
        for p in parts: 
            base = p.location.copy(); base.rotate(rot); p.location = Vector((at[0], at[1], z)) + base; p.rotation_euler = rot
    camera((4.6, -8.8, 6.1), (.2, .1, .75), 40, (.6, -.2, 1)); light((-8, 4, 9), (0, 0, 0), 7, 2100); light((7, 7, 7), (0, 0, 1), 5, 1500, (.8, .88, 1)); light((2, -9, 5), (0, 0, 1), 4, 380)

if which == "c":
    # a transistor cut open: what the simulation says of the field on the cut, under a mesh that is finer where it matters
    L, D, H = 3.1, 1.5, 1.9
    def field(x, z):    # 0..1: source and drain wells, and the channel between them
        u = (z - .0) / H; well = lambda c: math.exp(-(((abs(x - c)) / .95) ** 4)) * math.exp(-((1 - u) / .33) ** 2); drain = math.exp(-((x - .85) / .62) ** 2 - ((1 - u) / .36) ** 2)
        return min(1, .1 + .2 * u + .46 * well(-2.1) + .52 * well(2.1) + .95 * drain)
    img = bpy.data.images.new("f", 1024, 512); px = []
    stops = [(0, (.01, .02, .07)), (.3, (.03, .1, .36)), (.55, (.15, .38, .8)), (.75, (.75, .82, .9)), (1, (1., .62, .1))]
    for j in range(512):
        for i in range(1024):
            x, z = (i / 1023 * 2 - 1) * L, j / 511 * H; f = field(x, z)
            for (a, ca), (b, cb) in zip(stops, stops[1:]):
                if f <= b: t = (f - a) / (b - a); c = [p + (q - p) * t for p, q in zip(ca, cb)]; break
            px += [*c, 1]
    img.pixels = px; fm = mat("field", (1, 1, 1), rough=.35); t = fm.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); tx = t.nodes.new("ShaderNodeTexImage"); tx.image = img; t.links.new(tx.outputs[0], b.inputs["Base Color"]); t.links.new(tx.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .95
    box(-L, -D, .02, L, D, H, NAVY, .02)
    d = bpy.data.meshes.new("cut"); y = -D - .004; d.from_pydata([(-L, y, .02), (L, y, .02), (L, y, H), (-L, y, H)], [], [(0, 1, 2, 3)]); u = d.uv_layers.new(); [setattr(u.data[i], "uv", c) for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]; d.materials.append(fm); S.collection.objects.link(bpy.data.objects.new("cut", d))
    grid, line = mat("grid", (.6, .72, .95), emit=.16), []
    zs = [H * (1 - (k / 11) ** 1.9) for k in range(12)]; xs = sorted({s * v for v in [0, .22, .44, .66, .85, 1.02, 1.2, 1.42, 1.72, 2.1, 2.55, L] for s in (-1, 1)})
    line += [(x - .0042, y - .006, x + .0042, y, .02, H) for x in xs] + [(-L, y - .006, L, y, z - .0042, z + .0042) for z in zs if z > .02]
    boxes(line, grid, "mesh")
    for a, b2 in zip(xs, xs[1:]):    # the diagonals of the triangles near the channel
        for z1, z0 in list(zip(zs, zs[1:]))[:6]:
            c = bpy.data.curves.new("g", "CURVE"); c.dimensions = "3D"; c.bevel_depth = .0034; s = c.splines.new("POLY"); s.points.add(1); s.points[0].co = (a, y - .004, z0, 1); s.points[1].co = (b2, y - .004, z1, 1); c.materials.append(grid); S.collection.objects.link(bpy.data.objects.new("g", c))
    oxide = mat("oxide", (.7, .8, 1), rough=.08, alpha=.45)
    box(-1.05, -D, H, 1.05, D, H + .09, oxide); box(-1., -D, H + .09, 1., D, H + .55, SILVER, .04)
    for c in (-2.15, 2.15): box(c - .62, -D + .1, H, c + .62, D - .1, H + .3, GOLD, .04)
    def needle(tip, frm):
        a, b2 = Vector(tip), Vector(frm); v = b2 - a
        bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=.012, radius2=.13, depth=1.5, location=a + v.normalized() * .75); o = bpy.context.object; o.rotation_euler = v.to_track_quat("Z", "Y").to_euler(); o.data.materials.append(SILVER); bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=.13, depth=6, location=a + v.normalized() * 4.5); o = bpy.context.object; o.rotation_euler = v.to_track_quat("Z", "Y").to_euler(); o.data.materials.append(SILVER); bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.045, location=a); bpy.context.object.data.materials.append(LIVE)
    needle((-2.15, -.2, H + .3), (-6.2, 1.6, H + 3.6)); needle((0, .1, H + .55), (-.9, 5, H + 4.6)); needle((2.15, -.2, H + .3), (6.2, 1.8, H + 3.4))
    camera((3.9, -9.3, 5.9), (.05, -.2, 1.25), 42); light((-7, 3, 9), (0, 0, 0), 7, 1900); light((7, 5, 7), (0, 0, 1), 5, 1300, (.8, .88, 1)); light((2, -9, 5), (0, -1, 1), 4, 240)

S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = samples; S.cycles.use_denoising = True; S.cycles.max_bounces = 6; S.cycles.transparent_max_bounces = 12
S.render.threads_mode = "FIXED"; S.render.threads = 6
S.render.resolution_x = width; S.render.resolution_y = width * 2 // 3; S.render.resolution_percentage = 100
S.view_settings.view_transform = "AgX"; S.view_settings.exposure = .1
S.render.image_settings.file_format = "PNG"; S.render.filepath = out; bpy.ops.render.render(write_still=True)
