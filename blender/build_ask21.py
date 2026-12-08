"""
Schleicher ASK 21 (Poppenhausen, 1979-) for the sim's GLIDER family: two-seat tandem training sailplane,
17.00 m span, 17.95 m2, mid wing with ~4 deg dihedral, almost straight leading edge and a double-trapezoid
trailing edge swept forward (kink at 5.16 m), Schempp-Hirth airbrakes on the UPPER surface only, T-tail,
fixed main wheel behind the centre of gravity, nose wheel and tail wheel, two-piece canopy (front and rear
glazing with a fixed frame bar between them), two seats with two instrument panels (the rear one in an arch
behind the front seat), down-turned tips with skids.

Traced on the Wikimedia Commons three-view "Schleicher ASK 21 Three-view.svg" rendered at 3840 px
(.claude/planeadores/ask21/refs/3view_3840.png): the three views share one scale, 194.1 px/m (span
3304 px outer edge = 17.00 m; side view 1633 px = 8.40 m vs the published 8.35 m). Outlines were read
column by column from the rendered drawing (silhouette edges minus half a line width), not eyeballed:
side top / bottom, plan half-width, wing LE / TE, aileron hinge, airbrake caps, tailplane, fin, rudder,
wheels (circle fits on the visible arcs: main 0.195 m, nose 0.142 m, tail 0.095 m radius).

Frame (Blender, metres): +X nose, +Y left, +Z up; the fuselage stands level as in the three-view.
Centre of gravity (sim convention: model point (0.08, 0, 0.10)) = 0.35 m behind the wing root leading
edge (the flight-manual datum; CG range 234-469 mm behind it) and 0.15 m below the root chord line.

  blender -b -P blender/build_ask21.py -- [--previews] [--only VIEW,...] [--samples N] [--show-rear]
Outputs: public/models/glider/ask21.glb, blender/ask21.blend, blender/previews/ask21/*.png
Menu card: render with --previews --only thumb --show-rear, then
  magick blender/previews/ask21/thumb.png -resize 800x450 -quality 82 public/models/glider/thumbs/ask21.jpg
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Euler, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import gyrokit as K  # noqa: E402
from gyrokit import B, E, V, MB, MATS, TAU, lerp, airfoil_ring, naca4, pilot, controls, PANEL  # noqa: E402
import realpanel as RP  # noqa: E402

GLB = os.path.join(K.ROOT, 'public', 'models', 'glider', 'ask21.glb')
LIVERY = dict(body=('#F4F5F6', 0.0, 0.16), accent=('#D2232A', 0.0, 0.22), dark=('#2B2E33', 0.35, 0.32),
              seat=('#3A3F47', 0.0, 0.8))
REG = 'EC-K21'          # fictitious: 'K21' is not a valid Spanish mark (EC- + three letters)

# ---------------------------------------------------------------------------------------------------
# Fuselage (model coordinates, traced on the side and top views of the three-view)
# ---------------------------------------------------------------------------------------------------
XTIP, ZTIP = 2.983, -0.045
X_END = -5.04                       # tail cone ends on the rudder hinge
TOP = [(2.965, -0.014), (2.945, 0.007), (2.903, 0.038), (2.862, 0.069), (2.821, 0.100), (2.759, 0.141),
       (2.697, 0.177), (2.594, 0.228), (2.491, 0.280), (2.409, 0.316), (2.306, 0.357), (2.203, 0.398),
       (2.100, 0.434), (1.996, 0.470), (1.893, 0.501), (1.790, 0.532), (1.708, 0.553), (1.605, 0.584),
       (1.502, 0.604), (1.399, 0.630), (1.296, 0.651), (1.193, 0.671), (1.090, 0.687), (1.007, 0.697),
       (0.904, 0.713), (0.801, 0.718), (0.698, 0.726), (0.595, 0.729), (0.492, 0.730), (0.410, 0.729),
       (0.307, 0.727), (0.204, 0.722), (0.101, 0.713), (-0.002, 0.702), (-0.208, 0.682), (-0.394, 0.661),
       (-0.600, 0.630), (-0.806, 0.599), (-0.992, 0.574), (-1.198, 0.548), (-1.507, 0.522), (-1.795, 0.501),
       (-2.104, 0.476), (-2.393, 0.460), (-2.702, 0.440), (-2.991, 0.424), (-3.300, 0.409), (-3.609, 0.393),
       (-3.897, 0.383), (-4.103, 0.378), (-4.40, 0.372), (-4.80, 0.365), (X_END, 0.360)]
# belly (the nose and main wheel arcs replaced by the fuselage line drawn above them)
BOT = [(2.965, -0.076), (2.945, -0.086), (2.903, -0.107), (2.862, -0.122), (2.821, -0.132), (2.759, -0.153),
       (2.697, -0.168), (2.594, -0.194), (2.491, -0.215), (2.409, -0.230), (2.306, -0.246), (2.20, -0.258),
       (2.10, -0.270), (2.00, -0.281), (1.893, -0.292), (1.790, -0.302), (1.708, -0.307), (1.605, -0.313),
       (1.502, -0.318), (1.399, -0.318), (1.296, -0.318), (1.193, -0.318), (1.090, -0.315), (1.007, -0.313),
       (0.904, -0.307), (0.801, -0.297), (0.698, -0.292), (0.595, -0.282), (0.492, -0.277), (0.410, -0.272),
       (0.307, -0.268), (0.18, -0.284), (0.07, -0.307), (-0.04, -0.325), (-0.25, -0.305), (-0.43, -0.284),
       (-0.55, -0.222), (-0.64, -0.163), (-0.72, -0.118), (-0.806, -0.091), (-0.992, -0.065), (-1.198, -0.050),
       (-1.507, -0.024), (-1.795, -0.009), (-2.104, 0.012), (-2.393, 0.033), (-2.702, 0.048), (-2.991, 0.063),
       (-3.300, 0.079), (-3.609, 0.094), (-3.897, 0.105), (-4.103, 0.115), (-4.392, 0.130), (-4.70, 0.134),
       (X_END, 0.150)]
# plan half-width (top view; behind the wing root interpolated under the wing)
WID = [(2.94, 0.062), (2.90, 0.082), (2.86, 0.097), (2.82, 0.110), (2.738, 0.139), (2.656, 0.165),
       (2.574, 0.186), (2.49, 0.206), (2.41, 0.2215), (2.33, 0.237), (2.24, 0.252), (2.16, 0.268), (2.08, 0.282),
       (2.00, 0.294), (1.91, 0.304), (1.83, 0.314), (1.75, 0.323), (1.67, 0.330), (1.58, 0.338), (1.50, 0.344),
       (1.34, 0.351), (1.20, 0.355), (0.80, 0.355), (0.60, 0.351), (0.43, 0.345), (0.0, 0.335), (-0.40, 0.318),
       (-0.80, 0.296), (-1.13, 0.278), (-1.30, 0.268), (-1.465, 0.258), (-1.63, 0.252), (-1.96, 0.237),
       (-2.29, 0.2215), (-2.62, 0.206), (-2.95, 0.1906), (-3.28, 0.170), (-3.61, 0.1546), (-3.94, 0.139),
       (-4.19, 0.129), (-4.43, 0.118), (-4.70, 0.100), (X_END, 0.060)]


def _u(X):
    return math.sqrt(max(0.0, XTIP - X))


def _prof(pairs, tip):
    pairs = [(XTIP, tip)] + sorted(pairs, key=lambda p: -p[0])
    return B.hermite([_u(X) for X, _ in pairs], [z for _, z in pairs])


F_T = _prof(TOP, ZTIP)
F_B = _prof(BOT, ZTIP)
F_W = _prof(WID, 0.0)
# belt (widest line) as a fraction of the height: 0.42 on the egg-shaped cockpit section of the front
# view, 0.5 on the round boom; superellipse exponents 2.2 (front view fit) / 2.0
F_K = B.hermite([X_END, -1.6, -0.7, 2.6, XTIP], [0.50, 0.50, 0.42, 0.42, 0.38])
F_N = B.hermite([X_END, -1.6, -0.8, 2.4, XTIP], [2.0, 2.0, 2.2, 2.2, 2.0])


def hull(X):
    u = _u(X)
    zt, zb, w = F_T(u), F_B(u), max(F_W(u), 1e-4)
    zm = zb + F_K(X) * (zt - zb)
    n = F_N(X)
    return zt, zb, w, zm, n


def hull_half(X, m=36):
    zt, zb, w, zm, n = hull(X)
    half = []
    for i in range(m + 1):
        a = 0.5 * math.pi * i / m
        half.append((w * math.sin(a) ** (2 / n), zm + (zt - zm) * math.cos(a) ** (2 / n)))
    for i in range(1, m + 1):
        a = 0.5 * math.pi * i / m
        half.append((w * math.cos(a) ** (2 / n), zm - (zm - zb) * math.sin(a) ** (2 / n)))
    return half


def hull_ring(X, n_half=32, scale=1.0):
    h = E.resample2d(hull_half(X), n_half)
    zt, zb = h[0][1], h[-1][1]
    zc = 0.5 * (zt + zb)
    h = [(y * scale, zc + (z - zc) * scale) for y, z in h]
    return [V(X, y, z) for y, z in h] + [V(X, -y, z) for y, z in reversed(h[1:-1])]


def hull_y(X, Z):
    zt, zb, w, zm, n = hull(X)
    if Z >= zm:
        f = min(1.0, (Z - zm) / max(zt - zm, 1e-4))
    else:
        f = min(1.0, (zm - Z) / max(zm - zb, 1e-4))
    return w * max(0.0, 1 - f ** n) ** (1 / n)


def bottom(X):
    return F_B(_u(X))


def top(X):
    return F_T(_u(X))


# canopy glazing (side view, traced on the grey glass of the three-view): front canopy down to the
# diagonal front edge, frame bar 1.13-1.19, rear canopy back to 0.075 with its rising lower edge
FRONT_GLASS = [(2.37, 0.95), (2.36, 0.40), (2.331, 0.334), (2.13, 0.154), (2.07, 0.133), (2.00, 0.130),
               (1.70, 0.175), (1.255, 0.240), (1.21, 0.262), (1.192, 0.30), (1.19, 0.95)]
REAR_GLASS = [(1.125, 0.95), (1.123, 0.36), (1.09, 0.307), (1.02, 0.292), (0.75, 0.300), (0.55, 0.325),
              (0.48, 0.347), (0.43, 0.38), (0.40, 0.41), (0.30, 0.455), (0.224, 0.488), (0.15, 0.510),
              (0.111, 0.527), (0.085, 0.56), (0.075, 0.62), (0.075, 0.95)]
NOSE_RED = 2.62                     # red visibility cap on the nose ahead of this station


def build_hull():
    us = [0.012 * k for k in range(1, 40)]
    xs = [XTIP - u * u for u in us]
    for extra in (NOSE_RED,):
        xs.append(extra)
    x = min(xs)
    while x > X_END + 0.04:
        x -= 0.035
        xs.append(x)
    xs = sorted(set(round(v, 4) for v in xs if v > X_END + 0.01), reverse=True) + [X_END]
    rings = [[V(XTIP, 0, ZTIP)]] + [hull_ring(X) for X in xs]
    rings.append(hull_ring(X_END - 0.006, scale=0.8))
    mb = MB('pod')
    mb.loft(rings, 'Paint_White', closed=True, cap1=True)
    pod = mb.finish(sharp_angle=60)
    K.repaint(pod, lambda c: c.x > NOSE_RED, 'Paint_Accent')
    return pod


def split_canopy(pod):
    bm = bmesh.new()
    bm.from_mesh(pod.data)
    K.bisect_poly(bm, FRONT_GLASS)
    K.bisect_poly(bm, REAR_GLASS)
    bm.to_mesh(pod.data)
    bm.free()
    # white GRP frames, flush, no rubber (gyrokit rule 11)
    return K.split_glass(pod, lambda c: PANEL.inside(FRONT_GLASS, c.x, c.z) or PANEL.inside(REAR_GLASS, c.x, c.z),
                         frame_r=0.008, frame_mat='Paint_White', seal=False, thickness=0.010, name='canopy')


# ---------------------------------------------------------------------------------------------------
# Wing (top view + front view): LE almost straight, TE double trapezoid, 4.1 deg dihedral
# ---------------------------------------------------------------------------------------------------
SEMI = 8.50
LE0 = 0.43                          # root leading edge (CG datum = LE0 - 0.35)
ZLE0 = 0.267                        # root chord line at the leading edge (side view root section)
DIH = math.radians(4.1)
INC_R, INC_T = 2.8, 0.8             # root incidence from the drawn root section; 2 deg washout (assumed)
KINK = 5.16
AIL = (5.17, 7.97)                  # aileron span (top view)
ABRK = (2.74, 4.14)                 # airbrake caps (top view)
ABRK_OUT = 0.17


def LE(ay):
    return LE0 - 0.0086 * max(0.0, ay - 2.9)


def TE(ay):
    if ay <= KINK:
        return -1.0276 + 0.0958 * (ay - 0.62)
    return -0.5926 + 0.1397 * (ay - KINK)


def wing_geo(ay):
    le, te = LE(ay), TE(ay)
    c = le - te
    f = min(1.0, ay / SEMI)
    return dict(le=le, c=c, zle=ZLE0 + ay * math.tan(DIH), inc=math.radians(lerp(INC_R, INC_T, f)),
                t=lerp(0.196, 0.126, f), m=lerp(0.040, 0.030, f))


def wpt(y, s, tz, g=None):
    g = g or wing_geo(abs(y))
    ci, si = math.cos(g['inc']), math.sin(g['inc'])
    c = g['c']
    return V(g['le'] + c * (-s * ci - tz * si), y, g['zle'] + c * (-s * si + tz * ci))


def wing_loop(t, m, s0=0.0, s1=1.0, n=22):
    if s0 == 0.0 and s1 == 1.0:
        return airfoil_ring(n, t, m=m, p=0.4, te_min=0.0016)
    up, lo = [], []
    for i in range(n + 1):
        u = i / n
        s = lerp(s0, s1, (0.5 - 0.5 * math.cos(math.pi * u)) if s0 == 0.0 else u)
        yc, yt = naca4(s, t, m, 0.4)
        yt = max(yt, 0.0016) if s > 0 else 0.0
        up.append((s, yc + yt))
        lo.append((s, yc - yt))
    if s0 == 0.0:
        return up + lo[::-1][:-1]
    return up + lo[::-1]


def wing_section(y, s0=0.0, s1=1.0, n=22):
    g = wing_geo(abs(y))
    return [wpt(y, s, tz, g) for s, tz in wing_loop(g['t'], g['m'], s0, s1, n)]


def hinge_s(ay):
    """Aileron hinge as chord fraction (traced hinge line: X = -0.327 + 0.115 (y - 5.368))."""
    xh = -0.327 + 0.115 * (ay - 5.368)
    return (LE(ay) - xh) / (LE(ay) - TE(ay))


def hinge_pt(y):
    g = wing_geo(abs(y))
    s = hinge_s(abs(y))
    yc, _ = naca4(s, g['t'], g['m'], 0.4)
    return wpt(y, s, yc, g)


def build_wing():
    mb = MB('wing')
    ail_obs = {}
    tips = {}
    for sy in (1, -1):
        # root: every point pushed onto the fuselage skin (mid-way into its 10 mm wall)
        root = []
        for p in wing_section(0.0):
            root.append(V(p.x, sy * max(0.03, hull_y(p.x, p.z) - 0.005), p.z))
        ys_in = [0.42, 0.55, 0.75, 1.0, 1.5, 2.0, 2.5, ABRK[0], 3.4, ABRK[1], 4.6, AIL[0]]
        mb.loft([root] + [wing_section(sy * y) for y in ys_in], 'Paint_White', closed=True, cap1=True)
        # aileron bay: fixed part ahead of the hinge, closed by a flat spar face; aileron behind it
        ys_a = [AIL[0], 5.6, 6.2, 6.8, 7.4, AIL[1]]
        gap = 0.006
        mb.loft([wing_section(sy * y, 0.0, hinge_s(y) - gap / wing_geo(y)['c'], 14) for y in ys_a], 'Paint_White',
                closed=True, cap0=True, cap1=True)
        am = MB('aileron_' + ('L' if sy > 0 else 'R'))
        ys_ai = [AIL[0] + 0.012] + ys_a[1:-1] + [AIL[1] - 0.012]
        am.loft([wing_section(sy * y, hinge_s(y) + gap / wing_geo(y)['c'], 1.0, 8) for y in ys_ai], 'Paint_White',
                closed=True, cap0=True, cap1=True)
        h0, h1 = hinge_pt(sy * AIL[0]), hinge_pt(sy * AIL[1])
        ail = am.finish(origin=(h0 + h1) * 0.5, sharp_angle=40)
        axis = (h1 - h0).normalized()
        ail_obs[ail.name] = (ail, axis)
        # outer panel and the down-turned tip (front view: the tip turns down ~0.14 m into a skid)
        rings = [wing_section(sy * y) for y in (AIL[1], 8.15, 8.30)]
        g = wing_geo(8.30)
        base = wing_section(sy * 8.30)
        ctr = wpt(sy * 8.30, 0.5, 0.0, g)
        for yv, dz, sc, th in ((8.39, -0.008, 0.93, 0.95), (8.445, -0.030, 0.85, 0.85), (8.478, -0.066, 0.74, 0.72),
                               (8.494, -0.104, 0.60, 0.55), (8.501, -0.130, 0.42, 0.40)):
            ring = []
            for p in base:
                d = p - ctr
                ring.append(V(ctr.x + d.x * sc, sy * yv, ctr.z + d.z * th * sc + dz))
            rings.append(ring)
        last = rings[-1]
        cen = sum(last, Vector()) / len(last)
        rings.append([cen + V((p - cen).x * 0.5, 0.0, (p - cen).z * 0.3 - 0.008) for p in last])
        f0 = set(mb.bm.faces)
        mb.loft(rings, 'Paint_White', closed=True, cap1=True)
        tip_faces = set(mb.bm.faces) - f0
        idx = mb.mi('Paint_Accent')
        for f in tip_faces:
            f.material_index = idx
        # skid: small hard-wearing shoe under the turned-down tip
        low = min((v for f in tip_faces for v in f.verts), key=lambda v: v.co.z)
        sk = low.co.copy()
        mb.box(sk + V(-0.02, 0, 0.012), (0.16, 0.022, 0.028), 'Rubber', bevel=0.008, segs=2)
        tips[sy] = sk + V(-0.02, 0, -0.002)
        # airbrake: cap flush with the upper surface (node), dark slot under it, blade hidden in the wing
        build_airbrake(mb, sy)
    wing = mb.finish(sharp_angle=40)
    return wing, ail_obs, tips


def ab_center_x(ay):
    return -0.0785 + (ay - 2.82) * 0.0359


def upper_pt(y, X):
    """Point on the upper surface at chord station X (model) of span station y."""
    g = wing_geo(abs(y))
    s = (g['le'] - X) / g['c']
    for _ in range(3):              # incidence moves the point slightly: correct s
        yc, yt = naca4(s, g['t'], g['m'], 0.4)
        p = wpt(y, s, yc + yt, g)
        s += (p.x - X) / g['c']
    yc, yt = naca4(s, g['t'], g['m'], 0.4)
    return wpt(y, s, yc + yt, g)


def build_airbrake(static, sy):
    name = 'airbrake_' + ('L' if sy > 0 else 'R')
    nrm = V(0, -sy * math.sin(DIH), math.cos(DIH))
    hw = 0.031
    ys = [lerp(ABRK[0], ABRK[1], k / 10) for k in range(11)]
    top_rows, slot = [], []
    for y in ys:
        xc = ab_center_x(y)
        top_rows.append([upper_pt(sy * y, xc + hw * u) + nrm * 0.0012 for u in (1, 0.5, 0, -0.5, -1)])
        slot.append([upper_pt(sy * y, xc + hw * 0.92 * u) + nrm * 0.0004 for u in (1, -1)])
    # dark slot strip (shows when the cap rises)
    coords, faces = [], []
    for i, row in enumerate(slot):
        coords += row
    for i in range(len(slot) - 1):
        f = [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]
        faces.append(f if sy > 0 else f[::-1])
    static.faces(coords, faces, 'Paint_Dark', smooth=False)
    mb = MB(name)
    # cap: thin plate on the surface with its edges turned down
    th = 0.005
    rings = []
    for row in top_rows:
        dn = [p - nrm * th for p in row]
        rings.append(row + dn[::-1])
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    # blade under the cap (inside the wing when retracted), aluminium
    p0 = upper_pt(sy * ABRK[0], ab_center_x(ABRK[0]))
    p1 = upper_pt(sy * ABRK[1], ab_center_x(ABRK[1]))
    mid = (p0 + p1) * 0.5 - nrm * (0.005 + 0.075)
    d = (p1 - p0)
    L = d.length - 0.03
    d.normalize()
    rot = controls.basis(nrm.cross(d).normalized(), d, nrm).to_3x3().to_4x4()
    mb.box(mid, (0.004, L, 0.15), 'Metal_Frame', bevel=0.0015, segs=1, rot=rot)
    ob = mb.finish(origin=(p0 + p1) * 0.5, sharp_angle=40)
    controls.anim(ob, dict(src='airbrake', move=tuple(nrm * ABRK_OUT)))
    return ob


# ---------------------------------------------------------------------------------------------------
# Tail: fin + rudder, T tailplane + elevator (side and top views)
# ---------------------------------------------------------------------------------------------------
ZS = 1.535                          # tailplane chord plane (side view ellipse)
S_SPAN = 1.525
HINGE_S = -5.039                    # elevator hinge (top view, straight)
H_BOT, H_TOP = (-5.041, 0.13), (-5.124, 1.575)     # rudder hinge line (side view)
RUD_TOP = 1.575
F_FIN = B.hermite([0.20, 0.36, 0.378, 0.39, 0.411, 0.463, 0.514, 0.566, 0.617, 0.82, 1.03, 1.24, 1.44, 1.53],
                  [-4.00, -4.06, -4.10, -4.15, -4.209, -4.281, -4.317, -4.338, -4.353, -4.41, -4.461, -4.513,
                   -4.565, -4.588])


def fin_le(z):
    return F_FIN(z)


def hinge_x(z):
    return lerp(H_BOT[0], H_TOP[0], (z - H_BOT[1]) / (H_TOP[1] - H_BOT[1]))


def rud_te(z):
    if z < 0.257:
        return H_BOT[0] + (z - H_BOT[1]) / 0.127 * (-0.359)
    return lerp(-5.400, -5.384, (z - 0.257) / (RUD_TOP - 0.257))


def stab_le(ay):
    le = -4.497 - 0.166 * ay
    if ay > 1.40:
        le -= 0.09 * ((ay - 1.40) / (S_SPAN - 1.40)) ** 2
    return le


def stab_te(ay):
    return -5.253 + 0.0594 * ay


def stab_section(y, s0, s1, n=14, t=0.12):
    ay = abs(y)
    le, te = stab_le(ay), stab_te(ay)
    c = le - te
    loop = wing_loop(t, 0.0, s0, s1, n)
    return [V(le - s * c, y, ZS + tz * c) for s, tz in loop]


def build_tail():
    mb = MB('tail')
    # fin (fixed part), a symmetric section running to the rudder TE, cut at the hinge
    zs = [0.20, 0.30, 0.36, 0.40, 0.45, 0.52, 0.62, 0.80, 1.0, 1.2, 1.4, 1.52]
    rings = []
    for z in zs:
        le, te = fin_le(z), rud_te(max(z, 0.26))
        c = le - te
        s_end = (le - hinge_x(z) - 0.006) / c
        rings.append([V(le - s * c, tz * c, z) for s, tz in airfoil_ring(16, 0.11, te_min=0.002, s_end=s_end)])
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    # tailplane, fixed part (LE to the hinge) right across, rounded tips
    ys = [-S_SPAN + 0.004, -1.515, -1.50, -1.47, -1.43, -1.38, -1.1, -0.7, -0.35, -0.1, 0.0,
          0.1, 0.35, 0.7, 1.1, 1.38, 1.43, 1.47, 1.50, 1.515, S_SPAN - 0.004]
    rings = []
    for y in ys:
        ay = abs(y)
        le, te = stab_le(ay), stab_te(ay)
        s1 = (le - HINGE_S - 0.006) / (le - te)
        th = 1.0 if ay < 1.47 else max(0.35, 1.0 - (ay - 1.47) / 0.06)
        rings.append(stab_section(y, 0.0, s1, 14, t=0.12 * th))
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    # total-energy probe on the fin leading edge
    p = V(fin_le(1.05), 0, 1.05)
    mb.tube([p + V(0.02, 0, 0), p + V(0.16, 0, 0.0), p + V(0.20, 0, -0.03)], 0.004, 'Metal_Frame', n=8)
    return mb.finish(sharp_angle=45)


def build_elevator():
    mb = MB('elevator')
    for sy in (1, -1):
        ys = [0.05, 0.3, 0.7, 1.1, 1.38, 1.43, 1.47, 1.50]
        rings = []
        for y in ys:
            le, te = stab_le(y), stab_te(y)
            s0 = (le - HINGE_S + 0.006) / (le - te)
            th = 1.0 if y < 1.47 else max(0.5, 1.0 - (y - 1.47) / 0.06)
            rings.append(stab_section(sy * y, s0, 1.0, 8, t=0.12 * th))
        mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    ob = mb.finish(origin=V(HINGE_S, 0, ZS), sharp_angle=40)
    controls.anim(ob, dict(src='pitch', axis=(0, 1, 0), angle=22))
    return ob


def build_rudder():
    """Rudder: rounded nose on the raked hinge line, NACA thickness to the TE; red top half.
    Built in model axes; the object is turned afterwards so its local Z runs along the hinge."""
    mb = MB('rudder_fin')
    zs = [0.15, 0.20, 0.257, 0.30, 0.36, 0.50, 0.70, 0.95, 1.15, 1.35, 1.48, 1.53, 1.56, RUD_TOP]
    rings = []
    for z in zs:
        xh, te = hinge_x(z), rud_te(z)
        le = fin_le(max(z, 0.36))
        cfull = le - te
        s_h = (le - xh) / cfull
        n = 10
        up, lo = [], []
        for i in range(n + 1):
            s = s_h + 0.004 / cfull + (1 - s_h - 0.004 / cfull) * (i / n) ** 1.15
            _, yt = naca4(min(s, 1.0), 0.11)
            yt = max(yt, 0.0014) * cfull
            up.append(V(le - s * cfull, yt, z))
            lo.append(V(le - s * cfull, -yt, z))
        r0 = up[0].y
        nose = [V(xh - 0.004 + math.sin(math.pi * j / 6) * r0 * 0.9, math.cos(math.pi * j / 6) * r0, z)
                for j in range(1, 6)]
        rings.append(up + lo[::-1] + nose[::-1])
    f0 = set(mb.bm.faces)
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    red = mb.mi('Paint_Accent')
    for f in set(mb.bm.faces) - f0:
        if f.calc_center_median().z > 0.95:
            f.material_index = red
    for z in (0.35, 0.9, 1.45):
        mb.box(V(hinge_x(z) + 0.01, 0, z), (0.05, 0.016, 0.03), 'Metal_Frame', bevel=0.004, segs=1)
    hb, ht = V(H_BOT[0], 0, H_BOT[1]), V(H_TOP[0], 0, H_TOP[1])
    return mb.finish(origin=(hb + ht) * 0.5, sharp_angle=45), (ht - hb).normalized()


def align_rudder(ob, axis):
    """Turn the rudder node so that its local Z axis lies on the hinge (geometry stays put)."""
    zx = axis
    xx = (V(1, 0, 0) - zx * zx.x).normalized()
    yx = zx.cross(xx)
    R3 = Matrix((xx, yx, zx)).transposed()
    ob.data.transform(R3.inverted().to_4x4())
    ob.rotation_mode = 'XYZ'
    ob.rotation_euler = R3.to_euler('XYZ')


# ---------------------------------------------------------------------------------------------------
# Wheels and hooks
# ---------------------------------------------------------------------------------------------------
W_MAIN = (V(-0.229, 0, -0.277), 0.195, 0.125)       # centre, radius, width (5.00-5)
W_NOSE = (V(2.074, 0, -0.266), 0.142, 0.100)        # 4.00-4
W_TAIL = (V(-4.907, 0, 0.115), 0.095, 0.050)        # 200 x 50


def build_wheels(static):
    for name, (c, R, w) in (('wheel_main', W_MAIN), ('wheel_nose', W_NOSE), ('wheel_tail', W_TAIL)):
        ob = B.build_wheel(name, c, R, w, R * (0.55 if R > 0.12 else 0.6))
        ob['wheel_r'] = R
        # axle through the fork / well walls, dark well liner seen round the tyre
        static.cyl(c + V(0, w * 0.5 + 0.008, 0), c - V(0, w * 0.5 + 0.008, 0), 0.011 if R > 0.12 else 0.008,
                   'Metal_Frame', n=10)


def build_hooks(static):
    pts = {}
    for name, X in (('hook_nose', 2.75), ('hook_cg', 0.12)):
        zb = bottom(X)
        c = V(X, 0, zb - 0.004)
        static.box(c + V(0, 0, 0.012), (0.09, 0.05, 0.03), 'Metal_Frame', bevel=0.006, segs=1)
        static.box(c + V(0.0, 0, 0.002), (0.05, 0.026, 0.012), 'Paint_Dark', bevel=0.003, segs=1)
        ob = bpy.data.objects.new(name, None)
        ob.empty_display_type = 'PLAIN_AXES'
        ob.empty_display_size = 0.05
        ob.location = c - V(0, 0, 0.008)
        K.link(ob)
        pts[name] = ob.location.copy()
    return pts


# ---------------------------------------------------------------------------------------------------
# Cockpit: seats, controls, crew, panels
# ---------------------------------------------------------------------------------------------------
FRONT_HIP = V(1.66, 0, -0.165)
REAR_HIP = V(0.74, 0, -0.105)
BACK = 38.0


def clamp_inside(bm, wall=0.013):
    """Pull every vertex of a cockpit part that pokes through the fuselage shell back onto its inner skin
    (pedal floor brackets, lever boxes and the like where the hull narrows): they end up flush with the wall."""
    moved = 0
    for v in bm.verts:
        x, y, z = v.co
        if x > XTIP - 0.05 or x < X_END:
            continue
        for _ in range(2):
            zb, zt = bottom(x) + wall, top(x) - wall
            z = min(max(z, zb), zt)
            w = max(0.0, hull_y(x, z) - wall)
            if abs(y) > w:
                y = math.copysign(w, y)
        if (Vector((x, y, z)) - v.co).length > 1e-6:
            v.co = Vector((x, y, z))
            moved += 1
    if moved:
        print('  clamp_inside: %d vertices pulled onto the inner skin' % moved)


def outside_report(names):
    """Vertices of the crew outside the fuselage shell (they would show through the skin)."""
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or not any(o.name.startswith(n) for n in names):
            continue
        bad = []
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            if X_END < p.x < XTIP and (abs(p.y) > hull_y(p.x, p.z) + 0.002 or p.z < bottom(p.x) or p.z > top(p.x)):
                bad.append(p)
        if bad:
            print('  !! outside the hull: %s %d verts x %.2f..%.2f z %.2f..%.2f' % (
                o.name, len(bad), min(p.x for p in bad), max(p.x for p in bad), min(p.z for p in bad),
                max(p.z for p in bad)))


def seat(mb, hip, back_deg, width=0.40, waist=None, back_h=0.66, pan_len=0.42):
    b = math.radians(back_deg)
    u = V(-math.sin(b), 0, math.cos(b))
    f = V(math.cos(b), 0, math.sin(b))
    rb = Euler((0, -b, 0))
    c = V(hip.x + 0.13, 0, hip.z - 0.12)
    mb.box(c, (pan_len, width, 0.05), 'Seat', bevel=0.02, segs=2, rot=Euler((0, math.radians(-10), 0)))
    zb = bottom(c.x) + 0.05
    if c.z - 0.03 > zb:
        mb.box(V(c.x - 0.02, 0, (c.z - 0.03 + zb) * 0.5), (pan_len - 0.06, 0.14, c.z - 0.03 - zb),
               'Interior', bevel=0.01, segs=1)
    wb = waist if waist else width
    rings = []
    for k in range(7):
        t = k / 6
        cc = hip - f * 0.19 + u * (0.0 + back_h * t)
        w = lerp(wb, width, min(1.0, t * 1.6)) * 0.5
        ring = []
        for j in range(13):
            a = math.pi * j / 12
            ring.append(cc + V(0, math.cos(a) * w, 0) - f * (0.035 * math.sin(a)))
        for j in range(12, -1, -1):
            a = math.pi * j / 12
            ring.append(cc + V(0, math.cos(a) * w, 0) - f * (0.035 * math.sin(a) + 0.02))
        rings.append(ring)
    mb.loft(rings, 'Interior', closed=True, cap0=True, cap1=True)
    pad = hip - f * 0.155 + u * (back_h * 0.48)
    mb.box(pad, (0.035, wb * 0.8, back_h * 0.9), 'Seat', bevel=0.014, segs=2, rot=rb)


def glider_stick(base, top_, name):
    """Plain glider stick: steel tube in a leather gaiter, rubber grip, push-to-talk button."""
    controls.ensure_materials()
    mb = MB(name)
    base, top_ = Vector(base), Vector(top_)
    d = (top_ - base).normalized()
    mb.lathe([(0.0, 0.0), (0.045, 0.0), (0.045, 0.012), (0.036, 0.03), (0.040, 0.045), (0.028, 0.065),
              (0.030, 0.08), (0.016, 0.10), (0.0, 0.102)], base, d, 'Rubber', n=18)
    g0 = top_ - d * 0.12
    mb.cyl(base, g0 + d * 0.01, 0.010, 'Metal_Frame', n=12)
    prof = [(0.0, 0.0), (0.016, 0.0), (0.018, 0.01), (0.0175, 0.09), (0.019, 0.105), (0.014, 0.118), (0.0, 0.12)]
    mb.lathe(prof, g0, d, 'Grip_Rubber', n=18)
    fwd = (V(1, 0, 0) - d * d.x).normalized()
    b = top_ - d * 0.012 + fwd * 0.012
    mb.cyl(b, b + fwd * 0.008 + d * 0.004, 0.0055, 'Btn_Black', n=10)
    ob = mb.finish(origin=base, sharp_angle=40)
    return ob, g0 + d * 0.06, d


def lever(static, base, tip, knob_mat, r=0.016):
    static.cyl(base, tip, 0.006, 'Metal_Frame', n=8)
    static.sphere(tip, r, knob_mat, seg=14, rings=8)


def lever_node(name, base, tip, knob_mat, r=0.016):
    """A lever as a node of its own, origin on its pivot: the sim moves it (controls.anim) and the pilot's
    hand goes to it and holds it (src/core/aircraft/crew)."""
    mb = MB(name)
    lever(mb, base, tip, knob_mat, r)
    return mb.finish(origin=base, sharp_angle=40)


def eye_of(hip, back_deg):
    b = math.radians(back_deg)
    u = V(-math.sin(b), 0, math.cos(b))
    return hip + u * pilot.SPINE + u * 0.13 + V(0.035, 0, 0.072) + V(0.077, 0, 0.007)


def build_front_panel(ctrl, pod, canopy, eye):
    p0 = V(2.16, 0, 0.24)
    tilt = 14.0
    F = RP.Frame(p0, tilt)
    outline = RP.clip_to_hull(F, RP.rounded_rect(0.48, 0.22, 0.03), [pod, canopy], margin=0.012, origin=(0.0, -0.02))
    slots = [
        dict(k='asi', u=-0.118, v=0.03, d=0.082, unit='km/h', max=300, step=20, minor=10, to=330,
             arcs=[[65, 180, 'g'], [180, 280, 'y']], red=280),
        dict(k='vsi', u=0.0, v=0.03, d=0.082, unit='m/s', max=5),
        dict(k='alt', u=0.118, v=0.03, d=0.082, unit='m'),
        dict(k='compass', u=-0.105, v=-0.058, d=0.058),
        dict(k='slip', u=0.0, v=-0.035, w=0.07, h=0.018),
        dict(k='com', u=0.112, v=-0.058, w=0.061, h=0.061),
    ]
    items = [dict(type='label', text='ASK 21', u=0.0, v=-0.08, size=0.008),
             dict(type='knob', u=0.035, v=-0.07, d=0.016), dict(type='knob', u=-0.035, v=-0.07, d=0.016)]
    RP.build(ctrl, p0, tilt, outline, slots=slots, items=items, style={'finish': 'black'}, eye=eye)
    # glare-shield coaming over the panel, out to the nose
    rows = []
    for k in range(7):
        X = lerp(p0.x + 0.02, 2.42, k / 6)
        zt = top(X)
        w = hull_y(X, min(zt - 0.06, 0.30)) - 0.012
        zc = min(0.335 - (X - p0.x) * 0.30, zt - 0.03)
        row = []
        for j in range(15):
            a = math.pi * j / 14
            row.append(V(X, math.cos(a) * w, zc + math.sin(a) * 0.05))
        rows.append(row)
    ctrl.loft(rows, 'Panel', closed=False, smooth=True)
    return F


def build_rear_panel(ctrl, pod, canopy, eye):
    p0 = V(1.10, 0, 0.42)
    tilt = 10.0
    F = RP.Frame(p0, tilt)
    arch = [(-0.34, -0.14), (-0.125, -0.14), (-0.125, 0.07), (0.125, 0.07), (0.125, -0.14), (0.34, -0.14),
            (0.34, 0.17), (-0.34, 0.17)]
    outline = RP.clip_to_hull(F, RP.chaikin(arch, 1), [pod, canopy], margin=0.012, origin=(0.0, 0.15))
    slots = [
        dict(k='asi', u=-0.215, v=0.06, d=0.080, unit='km/h', max=300, step=20, minor=10, to=330,
             arcs=[[65, 180, 'g'], [180, 280, 'y']], red=280),
        dict(k='vsi', u=-0.215, v=-0.06, d=0.075, unit='m/s', max=5),
        dict(k='alt', u=0.215, v=0.06, d=0.080, unit='m'),
        dict(k='slip', u=0.215, v=-0.05, w=0.07, h=0.018),
    ]
    RP.build(ctrl, p0, tilt, outline, slots=slots, items=[], style={'finish': 'black'}, eye=eye, name='panel_face_2')
    return F


def build_cockpit(pod, canopy):
    ck = MB('cockpit')
    seat(ck, FRONT_HIP, BACK, width=0.26, waist=0.16, back_h=0.62)
    seat(ck, REAR_HIP, BACK, width=0.44, back_h=0.62)
    # bulkhead behind the rear seat (wing spar stubs and main wheel box behind it)
    ring = hull_ring(0.13, n_half=20, scale=0.96)
    ck.loft([ring, [p + V(-0.02, 0, 0) for p in ring]], 'Interior', closed=True, cap0=True, cap1=True)
    # nose-wheel box in the front footwell (pressed onto the floor by clamp_inside)
    c = W_NOSE[0]
    ck.box(V(c.x, 0, c.z + W_NOSE[1] * 0.62), (0.34, 0.12, 0.10), 'Interior', bevel=0.03, segs=2)
    clamp_inside(ck.bm)
    return ck.finish(sharp_angle=40, wn=True)


def build_controls(pod, canopy):
    ctrl = MB('controls_static')
    controls.ensure_materials()
    RP.ensure_materials()
    if 'Knob_Blue' not in MATS:
        B.make_mat('Knob_Blue', B.srgb('#1F5FB0'), rough=0.35)
        B.make_mat('Knob_Green', B.srgb('#1E8A3C'), rough=0.35)
        B.make_mat('Knob_Yellow', B.srgb('#E0B21A'), rough=0.35)
    eye = eye_of(FRONT_HIP, BACK)
    eye_r = eye_of(REAR_HIP, BACK)
    # front: stick between the knees, pilot with the right hand on it, boots on the pedals
    stick_base = V(2.03, 0, -0.26)
    stick, grip, axis = glider_stick(stick_base, V(1.99, 0, 0.075), 'stick')
    # (left hand on the thigh: on the airbrake knob its elbow drops onto the rear pilot's pedals)
    pilot.build_pilot('pilot_front', FRONT_HIP, BACK,
                      hands={'R': ('stick', grip, axis), 'L': ('rest', FRONT_HIP + V(0.27, 0.13, 0.12), None)},
                      feet={'L': V(2.40, 0.085, -0.07), 'R': V(2.40, -0.085, -0.07)}, knee_out=0.05,
                      elbow_out=0.06, rig=True)
    controls.pedals(ctrl, pilot.JOINTS['pilot_front'], bottom(2.45) + 0.015)
    # rear: stick behind the front seat, pedals either side of it
    rstick_base = V(1.06, 0, -0.27)
    rstick, _g, _a = glider_stick(rstick_base, V(1.01, 0, 0.05), 'stick_rear')
    controls.anim(rstick, dict(src='pitch', axis=(0, 1, 0), angle=-13), dict(src='roll', axis=(1, 0, 0), angle=11))
    rfeet = {'L': V(1.42, 0.235, -0.04), 'R': V(1.42, -0.235, -0.04)}
    pilot.build_pilot('pilot_rear', REAR_HIP, BACK,
                      hands={'R': ('rest', REAR_HIP + V(0.27, -0.13, 0.12), None),
                             'L': ('rest', REAR_HIP + V(0.27, 0.13, 0.12), None)},
                      feet=rfeet, knee_out=0.05, elbow_out=0.04)
    J = pilot.JOINTS['pilot_rear']
    for s in ('L', 'R'):
        ank, f = J['ankle'][s], J['foot_dir'][s]
        pc = ank + f * 0.105 - V(0, 0, 0.105)
        ctrl.box(pc, (0.14, 0.09, 0.008), 'Metal_Frame', bevel=0.003, segs=1,
                 rot=controls.basis(f, V(0, 1, 0), f.cross(V(0, 1, 0)).normalized()))
        zb = bottom(pc.x) + 0.01
        ctrl.box(V(pc.x + 0.06, pc.y, (pc.z + zb) * 0.5), (0.02, 0.06, max(0.02, pc.z - zb)), 'Metal_Frame',
                 bevel=0.002, segs=1)
    # levers on the left wall: airbrakes (blue), trim (green) and tow release (yellow)
    # (the front pilot's are nodes that move: airbrakes pulled back to open, trim back = nose up, release pulled)
    for i, (X, zb) in enumerate(((1.80, 0.0), (0.86, 0.02))):
        y = hull_y(X, zb - 0.12) - 0.045
        ab = (V(X - 0.06, y, zb - 0.10), V(X, y - 0.01, zb + 0.03))
        tr = (V(X + 0.10, y + 0.005, zb - 0.12), V(X + 0.13, y - 0.005, zb - 0.03))
        if i == 0:
            controls.anim(lever_node('airbrake_lever', *ab, 'Knob_Blue'), dict(src='airbrake', axis=(0, 1, 0), angle=-55))
            controls.anim(lever_node('trim_lever', *tr, 'Knob_Green', r=0.012), dict(src='trim', axis=(0, 1, 0), angle=-16))
        else:
            lever(ctrl, *ab, 'Knob_Blue')
            lever(ctrl, *tr, 'Knob_Green', r=0.012)
        ctrl.box(V(X + 0.06, y + 0.03, zb - 0.08), (0.30, 0.02, 0.05), 'Panel', bevel=0.006, segs=1)
    # (the front one sits on the left wall above the knee, where the strapped-in pilot reaches it: under the
    # panel it is some 88 cm from the shoulder, and Schleicher's own technical notes relocate that handle)
    for i, p in enumerate((V(2.00, hull_y(2.00, 0.14) - 0.055, 0.14), V(0.92, hull_y(0.92, 0.0) - 0.06, 0.0))):
        if i == 0:
            controls.anim(lever_node('release_knob', p + V(0.04, 0, 0.0), p, 'Knob_Yellow', r=0.014),
                          dict(src='release', move=(-0.05, 0, 0)))
            ctrl.box(p + V(0.05, 0.03, 0.0), (0.03, 0.07, 0.03), 'Panel', bevel=0.006, segs=1)
        else:
            lever(ctrl, p + V(0.04, 0, 0.0), p, 'Knob_Yellow', r=0.014)
    F1 = build_front_panel(ctrl, pod, canopy, eye)
    F2 = build_rear_panel(ctrl, pod, canopy, eye_r)
    RP.leg_section(F1)
    K.print_joints('pilot_front', K.Ref((0.08, 0.10)))
    K.print_joints('pilot_rear', K.Ref((0.08, 0.10)))
    clamp_inside(ctrl.bm)
    return ctrl.finish(sharp_angle=40), eye, stick_base, rstick_base


# ---------------------------------------------------------------------------------------------------
def build_details(pod):
    det = MB('details')
    # nose vent intake in the tip
    det.cyl(V(XTIP - 0.012, 0, ZTIP + 0.012), V(XTIP + 0.001, 0, ZTIP + 0.012), 0.012, 'Paint_Dark', n=14)
    # static ports on the nose sides, VHF whip under the rear fuselage
    for sy in (1, -1):
        X, Z = 2.30, 0.02
        ok, loc, nrm, _ = pod.ray_cast(V(X, sy * 1.0, Z), V(0, -sy, 0))
        if ok:
            det.cyl(loc - nrm * 0.002, loc + nrm * 0.002, 0.006, 'Metal_Frame', n=8)
    K.antenna(det, V(-1.6, 0, bottom(-1.6) + 0.01), (-0.35, 0, -1), length=0.30)
    return det.finish(sharp_angle=50)


def build_ask21():
    pod = build_hull()
    canopy, cframe, _seal = split_canopy(pod)
    wing, ails, tips = build_wing()
    tail = build_tail()
    elev = build_elevator()
    rud, raxis = build_rudder()
    gear = MB('gear')
    build_wheels(gear)
    hooks = build_hooks(gear)
    gear = gear.finish(sharp_angle=40)
    cockpit = build_cockpit(pod, canopy)
    ctrl, eye, sb, rsb = build_controls(pod, canopy)
    det = build_details(pod)
    regs = K.decal_text(pod, REG, -2.55, 0.255, size=0.17, mat='Paint_Dark')
    K.make_eye(eye)
    for sy, name in ((1, 'tip_L'), (-1, 'tip_R')):
        ob = bpy.data.objects.new(name, None)
        ob.empty_display_type = 'PLAIN_AXES'
        ob.empty_display_size = 0.05
        ob.location = tips[sy]
        K.link(ob)
    # aileron hinges: roll +1 (stick right) -> right aileron up, left down
    for nm, (ob, axis) in ails.items():
        ang = -16.0
        controls.anim(ob, dict(src='roll', axis=tuple(axis), angle=ang))
        te = wpt((1 if nm.endswith('L') else -1) * 6.5, 1.0, 0.0) - ob.location
        dz = (Matrix.Rotation(math.radians(ang), 3, axis) @ te).z - te.z
        print('ASK21 %s hinge axis (%.3f, %.3f, %.3f), TE moves %+.3f m in z for roll +1' % (nm, *axis, dz))
    outside_report(['pilot', 'stick', 'pedal', 'panel_face'])
    K.clearance(['pilot_front'], [bpy.data.objects.get('panel_face'), ctrl, pod, cockpit, canopy], ' (front)')
    K.clearance(['pilot_rear'], [bpy.data.objects.get('panel_face_2'), ctrl, pod, cockpit, canopy,
                                 bpy.data.objects.get('stick')], ' (rear)')
    K.finalize([pod, cframe, wing, tail, gear, cockpit, ctrl, det] + regs, [canopy])
    align_rudder(rud, raxis)
    # (rudder: the sim turns `rudder_<x>` nodes about their local Z (glTF Y) from the rest pose)
    nodes = {
        'stick': sb, 'stick_rear': rsb, 'eye_front': eye, 'pilot_rear': None, 'panel_face_2': None,
        'elevator': V(HINGE_S, 0, ZS), 'wheel_main': W_MAIN[0], 'wheel_nose': W_NOSE[0], 'wheel_tail': W_TAIL[0],
        'hook_nose': hooks['hook_nose'], 'hook_cg': hooks['hook_cg'], 'tip_L': tips[1], 'tip_R': tips[-1],
        'aileron_L': None, 'aileron_R': None, 'airbrake_L': None, 'airbrake_R': None,
    }
    K.required(nodes, drop=('throttle', 'throttle_brake', 'key'))
    report(eye)


def g(p):           # Blender -> sim (x forward, y up, z right)
    return '(%.3f, %.3f, %.3f)' % (p.x, p.z, -p.y)


def report(eye):
    print('ASK21 eye_front %s' % g(eye))
    for name, (c, R, w) in (('main', W_MAIN), ('nose', W_NOSE), ('tail', W_TAIL)):
        print('ASK21 wheel %-4s axle %s  contact %s  r %.3f' % (name, g(c), g(c - V(0, 0, R)), R))
    (cm, rm, _), (cn, rn, _), (ct, rt, _) = W_MAIN, W_NOSE, W_TAIL
    a_nose = math.degrees(math.atan2((cn.z - rn) - (cm.z - rm), cn.x - cm.x))
    a_tail = math.degrees(math.atan2((ct.z - rt) - (cm.z - rm), cm.x - ct.x))
    print('ASK21 attitude on nose+main wheels: %.2f deg nose-DOWN; on main+tail: %.2f deg nose-UP' % (a_nose, a_tail))


VIEWS = {
    'three_quarter_front': dict(loc=(13.5, 12.5, 6.0), target=(-1.0, 0.0, 0.3), lens=35, rotor=0, prop=0),
    'side': dict(loc=(-1.2, 19.0, 0.5), target=(-1.2, 0.0, 0.5), ortho=9.2, rotor=0, prop=0),
    'top': dict(loc=(-1.2, 0.0, 40.0), target=(-1.2, 0.0, 0.0), ortho=18.0, rotor=0, prop=0),
    'rear_three_quarter': dict(loc=(-14.0, -12.0, 6.0), target=(-1.0, 0.0, 0.4), lens=35, rotor=0, prop=0),
    'thumb': dict(extra=True, loc=(12.0, -13.0, 9.5), target=(-1.0, 0.0, -0.2), lens=36, rotor=0, prop=0),
    'front': dict(extra=True, loc=(30.0, 0.0, 0.5), target=(0.0, 0.0, 0.5), ortho=18.0, rotor=0, prop=0),
    'cockpit': dict(extra=True, loc=(2.6, 1.3, 1.3), target=(1.3, 0.0, 0.1), lens=30, rotor=0, prop=0),
    'tail_detail': dict(extra=True, loc=(-2.6, -3.0, 2.2), target=(-4.9, 0.0, 1.0), lens=35, rotor=0, prop=0),
    'nose_detail': dict(extra=True, loc=(4.6, -2.2, 0.3), target=(2.0, 0.0, 0.0), lens=40, rotor=0, prop=0),
    'tip_detail': dict(extra=True, loc=(9.6, 6.0, 0.6), target=(0.2, 8.3, 0.6), lens=55, rotor=0, prop=0),
    'pilot_eye': dict(extra=True, loc=(1.384, 0.0, 0.410), target=(2.6, 0.0, 0.30), lens=16, rotor=0, prop=0),
    'rear_eye': dict(extra=True, loc=(0.49, 0.0, 0.46), target=(1.6, 0.0, 0.32), lens=16, rotor=0, prop=0),
    'airbrakes': dict(extra=True, loc=(-1.5, 6.0, 3.2), target=(0.0, 3.4, 0.4), lens=40, rotor=0, prop=0),
}


def _previews_on_wheels():
    """Previews only (after the GLB export): stand the glider on its nose and main wheels, as it sits
    with the crew aboard, and let --airbrakes show the brakes out."""
    orig = B.render_previews

    def rp(scn):
        cm, rm, _ = W_MAIN
        cn, rn, _ = W_NOSE
        ang = math.atan2((cn.z - rn) - (cm.z - rm), cn.x - cm.x)
        piv = bpy.data.objects.new('preview_pivot', None)
        piv.location = cm - V(0, 0, rm)
        scn.collection.objects.link(piv)
        bpy.context.view_layer.update()
        for o in list(scn.collection.objects):
            if o is piv or o.type in ('CAMERA', 'LIGHT'):
                continue
            o.parent = piv
            o.matrix_parent_inverse = piv.matrix_world.inverted()
        if '--airbrakes' in K.ARGV:
            for nm in ('airbrake_L', 'airbrake_R'):
                ob = bpy.data.objects[nm]
                sy = 1 if nm.endswith('L') else -1
                ob.location += V(0, -sy * math.sin(DIH), math.cos(DIH)) * ABRK_OUT
        if '--hide-front' in K.ARGV:
            for o in scn.objects:
                if o.name.startswith('pilot_front'):
                    o.hide_render = True
        piv.rotation_euler = (0, ang, 0)
        bpy.context.view_layer.update()
        orig(scn)
    B.render_previews = rp


if __name__ == '__main__':
    _previews_on_wheels()
    K.run('ask21', build_ask21, LIVERY, views=VIEWS, glb=GLB, rest_ground=W_MAIN[0].z - W_MAIN[1])
