"""
Schleicher ASW 20 (Poppenhausen, 1977-) for the sim's GLIDER family: single-seat 15 m class sailplane
with camber-changing flaps over the whole trailing edge (16 % of the chord; inboard flaps 0.30-4.72 m,
ailerons 4.72-7.39 m that droop with them), Schempp-Hirth airbrakes on the UPPER surface only, double
taper wing (kink at 4.72 m) with down-rounded tips and no winglets, shoulder wing, slim pod with a long
one-piece canopy reaching back to the wing leading edge, thin tail boom, T-tail, retractable main wheel
ahead of the centre of gravity and a faired tail wheel. No nose wheel; one tow hook just ahead of the
main wheel.

Traced on the factory three-view of the ASW 20 B maintenance manual (page 32, Fig. 3.4-1, scanned at
5656 x 4000 px: .claude/planeadores/asw20/refs/3view_mm32_5656.png). Plan and front views 300 px/m
(span 4498 px = 15.00 m); side view 295 px/m (nose tip x 2779 px to rudder trailing edge x 4787 px =
6.80 m). Outlines were read column by column (line centres = silhouette edge minus half a line width),
not eyeballed: side top / belly, plan half-width, canopy edge, wing root section, fin, rudder hinge and
trailing edge, tailplane (plan), wheel circle (centre dot + dashed circle), tail-wheel fairing.
Wing planform, incidence, twist and dihedral as in the flight-model sheet (src/families/glider/sim/
airframes.ts, ASW20.wing), which comes from the same drawing scaled to the manual's 10.50 m2.
The plan view draws the cockpit 0.69 m wide and the front view 0.65 m: widths are the plan readings
scaled by WSCALE to the front view.

Frame (Blender, metres): +X nose, +Y left, +Z up; the fuselage stands level as in the three-view.
Centre of gravity (sim convention: model point (0.08, 0, 0.10)) = 310 mm behind the wing root leading
edge (x 0.39), the middle of the flight-manual range.

  blender -b -P blender/build_asw20.py -- [--previews] [--only VIEW,...] [--samples N]
        preview poses: [--flap DEG] [--ail DEG] [--airbrakes] [--gear-up]
Outputs: public/models/glider/asw20.glb, blender/asw20.blend, blender/previews/asw20/*.png
Menu card: render with --previews --only thumb, then
  magick blender/previews/asw20/thumb.png -resize 800x450 -quality 82 public/models/glider/thumbs/asw20.jpg

Moving parts (src/core/aircraft/AircraftView.ts): elevator, aileron_L/R, flap_L/R, airbrake_L/R and
flap_lever declare `extras.anim`; rudder_fin turns about its local Z (hinge). The retractable gear is the
node `gear` (origin on the retraction pivot, carries leg, fork and tow hook; the wheel `wheel_main` is its
child) and the doors `gear_door_L/R` (origin on their hinges): the parts list for `retractGear` of the
flight-model sheet is printed by gear_sheet() (lines 'ASW20 retract').
"""
import bpy, bmesh, math, os, sys, json, struct
from mathutils import Vector, Euler, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import gyrokit as K  # noqa: E402
from gyrokit import B, E, V, MB, MATS, TAU, lerp, airfoil_ring, naca4, pilot, controls, PANEL  # noqa: E402
import realpanel as RP  # noqa: E402

GLB = os.path.join(K.ROOT, 'public', 'models', 'glider', 'asw20.glb')
LIVERY = dict(body=('#F4F5F6', 0.0, 0.16), accent=('#D2232A', 0.0, 0.22), dark=('#2B2E33', 0.35, 0.32),
              seat=('#3A3F47', 0.0, 0.8))
REG = 'EC-W20'          # fictitious on purpose
COMP = 'W2'             # competition number on the fin


def arg_f(name, default=None):
    v = K.arg(name)
    return float(v) if v is not None else default


# ---------------------------------------------------------------------------------------------------
# Fuselage (model coordinates, traced on the side and top views of the three-view)
# ---------------------------------------------------------------------------------------------------
XTIP, ZTIP = 2.40, -0.07
X_END = -4.10                       # tail cone ends on the rudder hinge
WSCALE = 0.95                       # plan widths -> front-view width (0.65 m)
TOP = [(2.383, -0.043), (2.356, -0.021), (2.329, -0.004), (2.302, 0.013), (2.275, 0.027), (2.220, 0.059),
       (2.166, 0.086), (2.112, 0.115), (2.058, 0.140), (2.003, 0.167), (1.949, 0.191), (1.895, 0.213),
       (1.841, 0.234), (1.786, 0.253), (1.719, 0.275), (1.651, 0.297), (1.583, 0.318), (1.515, 0.337),
       (1.447, 0.355), (1.380, 0.370), (1.312, 0.384), (1.244, 0.396), (1.176, 0.407), (1.108, 0.417),
       (1.041, 0.426), (0.973, 0.433), (0.905, 0.439), (0.837, 0.444), (0.769, 0.448), (0.702, 0.451),
       (0.634, 0.453), (0.566, 0.454), (0.498, 0.454), (0.431, 0.452), (0.363, 0.449), (0.30, 0.443),
       (0.20, 0.428), (0.10, 0.410), (0.0, 0.393), (-0.15, 0.374), (-0.30, 0.360), (-0.519, 0.340),
       (-0.620, 0.327), (-0.722, 0.313), (-0.824, 0.300), (-0.925, 0.286), (-1.027, 0.273), (-1.129, 0.261),
       (-1.231, 0.248), (-1.332, 0.236), (-1.434, 0.224), (-1.536, 0.213), (-1.637, 0.203), (-1.739, 0.194),
       (-1.841, 0.185), (-1.942, 0.177), (-2.10, 0.165), (-2.417, 0.140), (-2.65, 0.120), (-2.892, 0.099),
       (-3.10, 0.086), (-3.264, 0.076), (-3.434, 0.068), (-3.70, 0.060), (-3.90, 0.056), (X_END, 0.052)]
BOT = [(2.383, -0.095), (2.356, -0.112), (2.329, -0.126), (2.302, -0.136), (2.275, -0.146), (2.220, -0.167),
       (2.166, -0.185), (2.112, -0.202), (2.058, -0.221), (2.003, -0.235), (1.949, -0.251), (1.895, -0.265),
       (1.841, -0.278), (1.786, -0.290), (1.685, -0.307), (1.583, -0.321), (1.481, -0.333), (1.380, -0.342),
       (1.278, -0.350), (1.176, -0.356), (1.075, -0.360), (0.973, -0.361), (0.871, -0.361), (0.769, -0.359),
       (0.668, -0.354), (0.566, -0.348), (0.464, -0.342), (0.363, -0.334), (0.261, -0.323), (0.159, -0.310),
       (0.058, -0.295), (-0.044, -0.279), (-0.146, -0.264), (-0.247, -0.250), (-0.349, -0.237),
       (-0.451, -0.222), (-0.553, -0.210), (-0.654, -0.199), (-0.756, -0.189), (-0.858, -0.179),
       (-0.959, -0.170), (-1.061, -0.162), (-1.163, -0.155), (-1.264, -0.147), (-1.366, -0.140),
       (-1.468, -0.133), (-1.569, -0.127), (-1.671, -0.121), (-1.773, -0.117), (-1.875, -0.116),
       (-2.5, -0.116), (-3.0, -0.117), (-3.3, -0.121), (-3.6, -0.124), (-3.8, -0.122), (-4.0, -0.112),
       (X_END, -0.104)]
# plan half-width (line centres of the top view; behind the wing root smoothed under the fillets)
WID = [(2.393, 0.030), (2.36, 0.047), (2.327, 0.062), (2.26, 0.089), (2.193, 0.118), (2.127, 0.144),
       (2.06, 0.168), (1.993, 0.187), (1.86, 0.226), (1.727, 0.257), (1.593, 0.282), (1.46, 0.303),
       (1.327, 0.318), (1.193, 0.331), (1.06, 0.338), (0.927, 0.342), (0.793, 0.343), (0.66, 0.342),
       (0.527, 0.338), (0.46, 0.334), (0.39, 0.322), (0.30, 0.298), (0.15, 0.262), (0.0, 0.237),
       (-0.30, 0.217), (-0.67, 0.202), (-1.0, 0.193), (-1.34, 0.180), (-1.67, 0.167), (-2.0, 0.152),
       (-2.34, 0.135), (-2.67, 0.120), (-3.0, 0.104), (-3.34, 0.087), (-3.67, 0.068), (-3.90, 0.058),
       (X_END, 0.048)]


def _u(X):
    return math.sqrt(max(0.0, XTIP - X))


def _prof(pairs, tip):
    pairs = [(XTIP, tip)] + sorted(pairs, key=lambda p: -p[0])
    return B.hermite([_u(X) for X, _ in pairs], [z for _, z in pairs])


F_T = _prof(TOP, ZTIP)
F_B = _prof(BOT, ZTIP)
F_W = _prof([(x, w * WSCALE) for x, w in WID], 0.0)
# belt (widest line) as a fraction of the height: 0.40 on the egg-shaped cockpit section of the front
# view (narrow canopy on top), 0.5 on the round boom; superellipse exponents 2.2 / 2.0
F_K = B.hermite([X_END, -1.6, -0.5, 2.0, XTIP], [0.50, 0.50, 0.40, 0.40, 0.38])
F_N = B.hermite([X_END, -1.6, -0.6, 2.2, XTIP], [2.0, 2.0, 2.2, 2.2, 2.0])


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


def belly_z(X, y):
    """Lower skin height at lateral offset y (door leaves, well edges)."""
    zt, zb, w, zm, n = hull(X)
    c = min(1.0, abs(y) / w) ** (n / 2)
    s = math.sqrt(max(0.0, 1 - c * c))
    return zm - (zm - zb) * s ** (2 / n)


def bottom(X):
    return F_B(_u(X))


def top(X):
    return F_T(_u(X))


# one-piece canopy (side view, traced on the canopy edge of the three-view: front on the top line at
# 1.945, lower edge just above the belt, back up to the wing leading edge)
GLASS = [(1.945, 0.95), (1.945, 0.192), (1.895, 0.152), (1.868, 0.127), (1.841, 0.096), (1.814, 0.059),
         (1.786, 0.035), (1.719, 0.012), (1.634, 0.015), (1.464, 0.020), (1.295, 0.032), (1.125, 0.044),
         (0.956, 0.052), (0.787, 0.062), (0.617, 0.074), (0.560, 0.090), (0.532, 0.111), (0.490, 0.160),
         (0.447, 0.225), (0.400, 0.295), (0.363, 0.349), (0.335, 0.400), (0.330, 0.95)]
# thin red cheat line under the canopy, nose to wing root
STRIPE = [(2.28, -0.086), (1.80, -0.035), (1.20, -0.018), (0.45, -0.010), (0.45, -0.032), (1.20, -0.040),
          (1.80, -0.057), (2.28, -0.108)]

# main wheel well: slot in the belly (x range, half width)
SLOT = (-0.035, 0.445)
SLOT_W = 0.082


def build_hull():
    us = [0.012 * k for k in range(1, 40)]
    xs = [XTIP - u * u for u in us]
    x = min(xs)
    while x > X_END + 0.04:
        x -= 0.035
        xs.append(x)
    xs = [v for v in xs if abs(v - SLOT[0]) > 0.012 and abs(v - SLOT[1]) > 0.012] + [SLOT[0], SLOT[1]]
    xs = sorted(set(round(v, 4) for v in xs if v > X_END + 0.01), reverse=True) + [X_END]
    rings = [[V(XTIP, 0, ZTIP)]] + [hull_ring(X, n_half=36) for X in xs]
    rings.append(hull_ring(X_END - 0.006, n_half=36, scale=0.8))
    mb = MB('pod')
    mb.loft(rings, 'Paint_White', closed=True, cap1=True)
    pod = mb.finish(sharp_angle=60)
    # wheel slot: cut along its four edges, drop the belly faces inside
    bm = bmesh.new()
    bm.from_mesh(pod.data)
    for co, no in ((V(SLOT[0], 0, 0), V(1, 0, 0)), (V(SLOT[1], 0, 0), V(1, 0, 0)),
                   (V(0, SLOT_W, 0), V(0, 1, 0)), (V(0, -SLOT_W, 0), V(0, 1, 0))):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=co, plane_no=no)
    kill = [f for f in bm.faces if (lambda c: SLOT[0] < c.x < SLOT[1] and abs(c.y) < SLOT_W and c.z < -0.15)(
        f.calc_center_median())]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(pod.data)
    bm.free()
    K.paint_poly(pod, STRIPE, 'Paint_Accent', test=lambda c: abs(c.y) > 0.1)
    return pod


def split_canopy(pod):
    bm = bmesh.new()
    bm.from_mesh(pod.data)
    K.bisect_poly(bm, GLASS)
    bm.to_mesh(pod.data)
    bm.free()
    # white GRP frame, flush, no rubber (gyrokit rule 11)
    return K.split_glass(pod, lambda c: PANEL.inside(GLASS, c.x, c.z) and c.z > -0.1,
                         frame_r=0.008, frame_mat='Paint_White', seal=False, thickness=0.010, name='canopy')


# ---------------------------------------------------------------------------------------------------
# Wing: double taper (kink 4.72 m), 2.5 deg dihedral, 2 deg incidence, -1.5 deg washout
# ---------------------------------------------------------------------------------------------------
SEMI = 7.50
LE0 = 0.39                          # root leading edge (CG datum = LE0 - 0.31)
ZLE0 = 0.254                        # root chord line at the leading edge
DIH = math.radians(2.5)
INC_R, INC_T = 2.0, 0.5
KINK = 4.72
FLAP = (0.30, KINK)                 # inboard flaps
AIL = (KINK, 7.39)                  # ailerons
HINGE = 0.84                        # flap / aileron hinge as chord fraction (16 % flaps)
ABRK = (1.875, 3.19)                # airbrake boxes (top view)
ABRK_OUT = 0.10                     # travel; the blade must stay inside the wing when closed
ABRK_BLADE = 0.066                  # blade height: the wing is ~78 mm deep at the outer end of the box
WATER_Y = 1.10                      # ballast dump outlets


def LE(ay):
    if ay <= KINK:
        return LE0 - 0.05 * ay / KINK
    return LE0 - 0.05 - 0.075 * (ay - KINK) / (SEMI - KINK)


def CHORD(ay):
    if ay <= KINK:
        return 0.95 - 0.26 * ay / KINK
    return 0.69 - 0.38 * (ay - KINK) / (SEMI - KINK)


def TE(ay):
    return LE(ay) - CHORD(ay)


def wing_geo(ay):
    f = min(1.0, ay / SEMI)
    return dict(le=LE(ay), c=CHORD(ay), zle=ZLE0 + ay * math.tan(DIH), inc=math.radians(lerp(INC_R, INC_T, f)),
                t=lerp(0.150, 0.130, f), m=lerp(0.035, 0.025, f))


P_CAM = 0.45


def wpt(y, s, tz, g=None):
    g = g or wing_geo(abs(y))
    ci, si = math.cos(g['inc']), math.sin(g['inc'])
    c = g['c']
    return V(g['le'] + c * (-s * ci - tz * si), y, g['zle'] + c * (-s * si + tz * ci))


def wing_loop(t, m, s0=0.0, s1=1.0, n=22):
    if s0 == 0.0 and s1 == 1.0:
        return airfoil_ring(n, t, m=m, p=P_CAM, te_min=0.0016)
    up, lo = [], []
    for i in range(n + 1):
        u = i / n
        s = lerp(s0, s1, (0.5 - 0.5 * math.cos(math.pi * u)) if s0 == 0.0 else u)
        yc, yt = naca4(s, t, m, P_CAM)
        yt = max(yt, 0.0016) if s > 0 else 0.0
        up.append((s, yc + yt))
        lo.append((s, yc - yt))
    if s0 == 0.0:
        return up + lo[::-1][:-1]
    return up + lo[::-1]


def wing_section(y, s0=0.0, s1=1.0, n=22):
    g = wing_geo(abs(y))
    return [wpt(y, s, tz, g) for s, tz in wing_loop(g['t'], g['m'], s0, s1, n)]


def surface_section(y, gap=0.004, n=10):
    """Flap / aileron section: hinge -> trailing edge, with a round nose centred on the hinge (camber
    line at HINGE) that tucks under the fixed part, so the surface hinges cleanly at any deflection."""
    g = wing_geo(abs(y))
    t, m, c = g['t'], g['m'], g['c']
    yc_h, yt_h = naca4(HINGE, t, m, P_CAM)
    s0 = HINGE + gap / c
    up, lo = [], []
    for i in range(n + 1):
        s = lerp(s0, 1.0, (i / n) ** 1.1)
        yc, yt = naca4(s, t, m, P_CAM)
        yt = max(yt, 0.0014)
        up.append((s, yc + yt))
        lo.append((s, yc - yt))
    r = yt_h * 0.92
    nose = []
    for j in range(1, 8):
        ph = -0.5 * math.pi + math.pi * j / 8
        nose.append((HINGE - r * math.cos(ph), yc_h + r * math.sin(ph)))
    loop = up + lo[::-1] + nose
    return [wpt(y, s, tz, g) for s, tz in loop]


def hinge_pt(y):
    g = wing_geo(abs(y))
    yc, _ = naca4(HINGE, g['t'], g['m'], P_CAM)
    return wpt(y, HINGE, yc, g)


def lower_pt(y, s):
    g = wing_geo(abs(y))
    yc, yt = naca4(s, g['t'], g['m'], P_CAM)
    return wpt(y, s, yc - yt, g)


SURF = {}           # name -> (object, hinge axis (Blender), hinge origin)


def build_surface(name, sy, y0, y1, ys_mid):
    mb = MB(name)
    ys = [y0] + [y for y in ys_mid if y0 < y < y1] + [y1]
    mb.loft([surface_section(sy * y) for y in ys], 'Paint_White', closed=True, cap0=True, cap1=True)
    h0, h1 = hinge_pt(sy * y0), hinge_pt(sy * y1)
    ob = mb.finish(origin=(h0 + h1) * 0.5, sharp_angle=40)
    axis = (h1 - h0).normalized()           # inboard -> outboard
    SURF[name] = (ob, axis, (h0 + h1) * 0.5)
    return ob, axis


def build_wing():
    mb = MB('wing')
    tips, water = {}, {}
    gap = 0.006
    for sy in (1, -1):
        sfx = 'L' if sy > 0 else 'R'
        # root: every point pushed onto the fuselage skin (mid-way into its 10 mm wall)
        root = []
        for p in wing_section(0.0):
            root.append(V(p.x, sy * max(0.03, hull_y(p.x, p.z) - 0.005), p.z))
        mb.loft([root] + [wing_section(sy * y) for y in (0.24, FLAP[0])], 'Paint_White', closed=True, cap1=True)
        # fixed part ahead of the hinge from the flap root to the aileron tip, closed by a flat spar face
        ys = [FLAP[0], 0.45, 0.7, 1.0, 1.4, ABRK[0], 2.2, 2.6, ABRK[1], 3.6, 4.1, KINK, 5.2, 5.7, 6.2, 6.7,
              7.1, AIL[1]]
        mb.loft([wing_section(sy * y, 0.0, HINGE - gap / wing_geo(y)['c'], 16) for y in ys], 'Paint_White',
                closed=True, cap0=True, cap1=True)
        mids = ys[1:-1]
        build_surface('flap_' + sfx, sy, FLAP[0] + 0.006, FLAP[1] - 0.006, mids)
        build_surface('aileron_' + sfx, sy, AIL[0] + 0.006, AIL[1] - 0.006, mids)
        # outer panel and the down-rounded tip (front view: the tip turns down ~5 cm, no skid)
        rings = [wing_section(sy * y) for y in (AIL[1], 7.43)]
        base = wing_section(sy * 7.43)
        g = wing_geo(7.43)
        ctr = wpt(sy * 7.43, 0.45, 0.0, g)
        for yv, dz, sc, th in ((7.455, -0.004, 0.97, 0.94), (7.475, -0.014, 0.91, 0.82), (7.488, -0.027, 0.80, 0.66),
                               (7.496, -0.040, 0.64, 0.50), (7.500, -0.048, 0.44, 0.36)):
            ring = []
            for p in base:
                d = p - ctr
                ring.append(V(ctr.x + d.x * sc, sy * yv, ctr.z + d.z * th * sc + dz))
            rings.append(ring)
        last = rings[-1]
        cen = sum(last, Vector()) / len(last)
        rings.append([cen + V((p - cen).x * 0.5, 0.0, (p - cen).z * 0.3 - 0.004) for p in last])
        f0 = set(mb.bm.faces)
        mb.loft(rings, 'Paint_White', closed=True, cap1=True)
        tip_faces = set(mb.bm.faces) - f0
        low = min((v for f in tip_faces for v in f.verts), key=lambda v: v.co.z)
        tips[sy] = low.co.copy()
        # airbrake: cap flush with the upper surface (node), dark slot under it, blade hidden in the wing
        build_airbrake(mb, sy)
        # ballast dump outlet: small dark drain on the lower surface just behind mid-chord
        pw = lower_pt(sy * WATER_Y, 0.56)
        mb.cyl(pw + V(0, 0, 0.006), pw - V(0, 0, 0.004), 0.014, 'Paint_Dark', n=14)
        mb.cyl(pw + V(0, 0, 0.003), pw - V(0, 0, 0.0055), 0.009, 'Metal_Frame', n=12)
        water[sy] = pw - V(0, 0, 0.008)
    wing = mb.finish(sharp_angle=40)
    return wing, tips, water


def ab_center_x(ay):
    return LE(ay) - 0.57 * CHORD(ay)


def upper_pt(y, X):
    """Point on the upper surface at chord station X (model) of span station y."""
    g = wing_geo(abs(y))
    s = (g['le'] - X) / g['c']
    for _ in range(3):
        yc, yt = naca4(s, g['t'], g['m'], P_CAM)
        p = wpt(y, s, yc + yt, g)
        s += (p.x - X) / g['c']
    yc, yt = naca4(s, g['t'], g['m'], P_CAM)
    return wpt(y, s, yc + yt, g)


def ab_normal(sy):
    return V(0, -sy * math.sin(DIH), math.cos(DIH))


def build_airbrake(static, sy):
    name = 'airbrake_' + ('L' if sy > 0 else 'R')
    nrm = ab_normal(sy)
    hw = 0.028
    ys = [lerp(ABRK[0], ABRK[1], k / 10) for k in range(11)]
    top_rows, slot = [], []
    for y in ys:
        xc = ab_center_x(y)
        top_rows.append([upper_pt(sy * y, xc + hw * u) + nrm * 0.0012 for u in (1, 0.5, 0, -0.5, -1)])
        slot.append([upper_pt(sy * y, xc + hw * 0.92 * u) + nrm * 0.0004 for u in (1, -1)])
    coords, faces = [], []
    for row in slot:
        coords += row
    for i in range(len(slot) - 1):
        f = [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]
        faces.append(f if sy > 0 else f[::-1])
    static.faces(coords, faces, 'Paint_Dark', smooth=False)
    mb = MB(name)
    th = 0.005
    rings = []
    for row in top_rows:
        dn = [p - nrm * th for p in row]
        rings.append(row + dn[::-1])
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    p0 = upper_pt(sy * ABRK[0], ab_center_x(ABRK[0]))
    p1 = upper_pt(sy * ABRK[1], ab_center_x(ABRK[1]))
    mid = (p0 + p1) * 0.5 - nrm * (0.005 + ABRK_BLADE / 2)
    d = (p1 - p0)
    L = d.length - 0.03
    d.normalize()
    rot = controls.basis(nrm.cross(d).normalized(), d, nrm).to_3x3().to_4x4()
    mb.box(mid, (0.004, L, ABRK_BLADE), 'Metal_Frame', bevel=0.0015, segs=1, rot=rot)
    ob = mb.finish(origin=(p0 + p1) * 0.5, sharp_angle=40)
    controls.anim(ob, dict(src='airbrake', move=tuple(nrm * ABRK_OUT)))
    return ob


# ---------------------------------------------------------------------------------------------------
# Tail: fin + rudder, T tailplane + elevator (side and top views)
# ---------------------------------------------------------------------------------------------------
ZS = 1.172                          # tailplane chord plane (side view)
S_SPAN = 1.10
HINGE_S = -4.092                    # elevator hinge (top view, straight; 27 % of the root chord)
H_BOT, H_TOP = (-4.102, -0.094), (-4.176, 1.150)     # rudder hinge line (side view)
RUD_TE = -4.393
RUD_TOP = 1.146
RUD_BOT_TE = -0.043                 # rudder bottom edge rises from the hinge foot to the TE
F_FIN = B.hermite([0.0, 0.04, 0.066, 0.09, 0.13, 0.228, 0.567, 0.906, 1.144, 1.20],
                  [-3.47, -3.50, -3.535, -3.565, -3.585, -3.607, -3.651, -3.705, -3.742, -3.75])


def fin_le(z):
    return F_FIN(z)


def hinge_x(z):
    return lerp(H_BOT[0], H_TOP[0], (z - H_BOT[1]) / (H_TOP[1] - H_BOT[1]))


def rud_te(z):
    if z < RUD_BOT_TE:
        return H_BOT[0] + (RUD_TE - H_BOT[0]) * (z - H_BOT[1]) / (RUD_BOT_TE - H_BOT[1])
    return RUD_TE


def stab_base(ay):
    return -3.737 - 0.091 * ay, -4.223 + 0.040 * ay


def stab_le_te(ay):
    le, te = stab_base(min(ay, 0.98))
    if ay > 0.98:
        le, te = stab_base(ay)
        f = min(1.0, (ay - 0.98) / (S_SPAN - 0.98))
        k = max(math.sqrt(max(0.0, 1 - f * f)), 0.10)
        mid = 0.5 * (le + te)
        h = 0.5 * (le - te) * k
        # the rounded tip closes onto the hinge line side (elevator horn stays aft)
        mid -= 0.25 * (le - te) * (1 - k)
        le, te = mid + h, mid - h
    return le, te


def stab_section(y, s0, s1, n=14, t=0.10):
    le, te = stab_le_te(abs(y))
    c = le - te
    loop = wing_loop(t, 0.0, s0, s1, n)
    return [V(le - s * c, y, ZS + tz * c) for s, tz in loop]


def build_tail():
    mb = MB('tail')
    # fin (fixed part), a symmetric section running to the rudder TE, cut at the hinge
    zs = [0.0, 0.04, 0.066, 0.09, 0.13, 0.20, 0.30, 0.45, 0.62, 0.80, 1.0, 1.10, ZS]
    rings = []
    for z in zs:
        le, te = fin_le(z), rud_te(max(z, RUD_BOT_TE))
        c = le - te
        s_end = (le - hinge_x(z) - 0.006) / c
        rings.append([V(le - s * c, tz * c, z) for s, tz in airfoil_ring(16, 0.11, te_min=0.002, s_end=s_end)])
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    # tailplane, fixed part (LE to the hinge) right across, rounded tips
    ys = [-S_SPAN + 0.004, -1.09, -1.07, -1.04, -1.0, -0.96, -0.7, -0.4, -0.15, 0.0,
          0.15, 0.4, 0.7, 0.96, 1.0, 1.04, 1.07, 1.09, S_SPAN - 0.004]
    rings = []
    for y in ys:
        ay = abs(y)
        le, te = stab_le_te(ay)
        s1 = min(0.97, (le - HINGE_S - 0.006) / (le - te))
        if HINGE_S + 0.006 > te:
            s1 = min(s1, 0.97)
        th = 1.0 if ay < 1.0 else max(0.35, 1.0 - (ay - 1.0) / 0.12)
        rings.append(stab_section(y, 0.0, max(0.3, s1), 14, t=0.10 * th))
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    # total-energy probe on the fin leading edge
    p = V(fin_le(0.95), 0, 0.95)
    mb.tube([p + V(0.02, 0, 0), p + V(0.15, 0, 0.0), p + V(0.19, 0, -0.03)], 0.004, 'Metal_Frame', n=8)
    return mb.finish(sharp_angle=45)


def build_elevator():
    mb = MB('elevator')
    for sy in (1, -1):
        ys = [0.045, 0.2, 0.45, 0.7, 0.96, 1.0, 1.04, 1.07]
        rings = []
        for y in ys:
            le, te = stab_le_te(y)
            if HINGE_S + 0.006 >= te + 0.01:
                s0 = (le - HINGE_S + 0.006) / (le - te)
            else:
                s0 = 0.9
            th = 1.0 if y < 1.0 else max(0.5, 1.0 - (y - 1.0) / 0.12)
            rings.append(stab_section(sy * y, min(s0, 0.95), 1.0, 8, t=0.10 * th))
        mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    ob = mb.finish(origin=V(HINGE_S, 0, ZS), sharp_angle=40)
    controls.anim(ob, dict(src='pitch', axis=(0, 1, 0), angle=22))
    return ob


def build_rudder():
    """Rudder: rounded nose on the raked hinge line, NACA thickness to the TE.
    Built in model axes; the object is turned afterwards so its local Z runs along the hinge."""
    mb = MB('rudder_fin')
    zs = [-0.088, -0.07, -0.043, 0.0, 0.10, 0.25, 0.45, 0.70, 0.95, 1.08, 1.12, RUD_TOP]
    rings = []
    for z in zs:
        xh, te = hinge_x(z), rud_te(z)
        le = fin_le(max(z, 0.13))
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
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    for z in (0.15, 0.6, 1.05):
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
# Wheels, retractable gear, doors, hook
# ---------------------------------------------------------------------------------------------------
W_MAIN = (V(0.227, 0, -0.385), 0.18, 0.13)          # 5.00-5: axle (three-view centre dot), radius, width
W_TAIL = (V(-3.875, 0, -0.125), 0.095, 0.05)        # in its fairing (bottom of the drawn fairing)
PIVOT = V(0.45, 0, -0.20)                           # retraction pivot (lateral axis)
GEAR_UP = 75.0                                      # deg about Blender +Y: the wheel swings aft and up
DOOR_OPEN = 90.0                                    # door leaves hang straight down when open
HOOK = V(0.42, 0, -0.34)
GEAR = []                                           # (node, hinge point, unit axis (Blender), deg down->up, late)


def door_hinge(sy):
    a = V(SLOT[0] + 0.01, sy * SLOT_W, belly_z(SLOT[0] + 0.01, SLOT_W))
    b = V(SLOT[1] - 0.01, sy * SLOT_W, belly_z(SLOT[1] - 0.01, SLOT_W))
    return a, b


def build_gear():
    c, R, w = W_MAIN
    mb = MB('gear')
    # pivot tube across the well, two fork plates down to the axle (outside the tyre), axle
    mb.cyl(PIVOT + V(0, -0.075, 0), PIVOT + V(0, 0.075, 0), 0.016, 'Metal_Frame', n=14)
    d = V(c.x - PIVOT.x, 0, c.z - PIVOT.z)
    L = d.length
    d.normalize()
    rot = controls.basis(d, V(0, 1, 0), d.cross(V(0, 1, 0)).normalized())
    for sy in (1, -1):
        mid = (PIVOT + c) * 0.5 + V(0, sy * 0.072, 0)
        mb.box(mid, (L + 0.05, 0.006, 0.05), 'Paint_Dark', bevel=0.003, segs=1, rot=rot)
    mb.cyl(c + V(0, -0.078, 0), c + V(0, 0.078, 0), 0.011, 'Metal_Frame', n=10)
    # tow hook (on the gear: it cannot be retracted with the rope on) + its arm from the pivot tube
    mb.tube([PIVOT + V(-0.01, 0, -0.01), HOOK + V(0.01, 0, 0.035)], 0.010, 'Metal_Frame', n=10)
    mb.box(HOOK + V(0, 0, 0.018), (0.07, 0.04, 0.03), 'Metal_Frame', bevel=0.006, segs=1)
    mb.box(HOOK + V(0.0, 0, 0.004), (0.045, 0.022, 0.012), 'Paint_Dark', bevel=0.003, segs=1)
    gear = mb.finish(origin=PIVOT, sharp_angle=40)
    wheel = B.build_wheel('wheel_main', c, R, w, R * 0.55)
    wheel['wheel_r'] = R
    GEAR.append(('gear', PIVOT.copy(), V(0, 1, 0), GEAR_UP, False))
    return gear, wheel


def build_doors():
    """Two leaves closing the slot (built closed, flush with the belly, then opened about their outer
    hinge: that is the rest pose with the gear down)."""
    out = []
    for sy in (1, -1):
        name = 'gear_door_' + ('L' if sy > 0 else 'R')
        a, b = door_hinge(sy)
        axis = (b - a).normalized()
        mb = MB(name)
        nx, ny = 12, 5
        xs = [lerp(SLOT[0] + 0.006, SLOT[1] - 0.006, i / nx) for i in range(nx + 1)]
        ysl = [lerp(SLOT_W - 0.002, 0.003, j / ny) for j in range(ny + 1)]
        outer = [[V(x, sy * y, belly_z(x, y) + 0.001) for y in ysl] for x in xs]
        inner = [[p + V(0, 0, 0.004) for p in row] for row in outer]
        coords, faces = [], []
        nr = ny + 1

        def idx(layer, i, j):
            return layer * (nx + 1) * nr + i * nr + j
        for row in outer:
            coords += row
        for row in inner:
            coords += row
        for i in range(nx):
            for j in range(ny):
                faces.append([idx(0, i, j), idx(0, i + 1, j), idx(0, i + 1, j + 1), idx(0, i, j + 1)])
                faces.append([idx(1, i, j), idx(1, i, j + 1), idx(1, i + 1, j + 1), idx(1, i + 1, j)])
        for i in range(nx):
            for j in (0, ny):
                faces.append([idx(0, i, j), idx(1, i, j), idx(1, i + 1, j), idx(0, i + 1, j)])
        for i in (0, nx):
            for j in range(ny):
                faces.append([idx(0, i, j), idx(0, i, j + 1), idx(1, i, j + 1), idx(1, i, j)])
        mb.faces(coords, faces, 'Paint_White', smooth=False)
        mid = (a + b) * 0.5
        ob = mb.finish(origin=mid, sharp_angle=30)
        # open: inner edge swings down (left leaf +90 about the rear->front hinge axis, right leaf -90)
        ang = math.radians(DOOR_OPEN) * (1 if sy > 0 else -1)
        ob.data.transform(Matrix.Rotation(ang, 4, axis))
        GEAR.append((name, mid.copy(), axis.copy(), -math.degrees(ang), True))
        out.append(ob)
    return out


def _swept_pts(names, hinge, ang, axis):
    bpy.context.view_layer.update()
    M = Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(ang), 4, axis) @ Matrix.Translation(-hinge)
    pts = []
    for nm in names:
        ob = bpy.data.objects[nm]
        mw = M @ ob.matrix_world
        pts += [mw @ v.co for v in ob.data.vertices]
    return pts


def build_well():
    """Dark well over the slot whose roof follows the swept envelope of leg + wheel (+ 2 cm)."""
    pts = []
    for k in range(0, 26):
        pts += _swept_pts(['gear', 'wheel_main'], PIVOT, GEAR_UP * k / 25, V(0, 1, 0))
    x0, x1 = SLOT[0] - 0.005, SLOT[1] + 0.03
    n = 20
    roof = []
    for j in range(n + 1):
        X = lerp(x0, x1, j / n)
        near = [p.z for p in pts if abs(p.x - X) < (x1 - x0) / n + 0.02]
        roof.append(max(near) + 0.02 if near else bottom(X) + 0.03)
    for j in range(1, n):
        roof[j] = max(roof[j], 0.5 * (roof[j - 1] + roof[j + 1]))
    hw = SLOT_W + 0.003
    mb = MB('well')
    rows = []
    for j in range(n + 1):
        X = lerp(x0, x1, j / n)
        zb = belly_z(X, hw) - 0.002
        zt = max(roof[j], zb + 0.02)
        rows.append([V(X, hw, zb), V(X, hw, zt), V(X, -hw, zt), V(X, -hw, zb)])
    for j in range(n):
        a, b = rows[j], rows[j + 1]
        for i in range(3):
            # faces wound to look INTO the well (seen from below)
            mb.faces([b[i], b[i + 1], a[i + 1], a[i]], [[0, 1, 2, 3]], 'Interior', smooth=False)
    mb.faces(rows[0], [[0, 1, 2, 3]], 'Interior', smooth=False)
    mb.faces(rows[-1], [[3, 2, 1, 0]], 'Interior', smooth=False)
    print('ASW20 well: X %.3f..%.3f, roof z max %.3f (at x %.3f)' % (
        x0, x1, max(roof), lerp(x0, x1, roof.index(max(roof)) / n)))
    return mb.finish(sharp_angle=30, recalc=False)


def build_tail_wheel():
    c, R, w = W_TAIL
    ob = B.build_wheel('wheel_tail', c, R, w, R * 0.6)
    ob['wheel_r'] = R
    # the photos (D-KMCY, 4X-GGG) show a bare wheel half sunk in the boom, held by two short plates
    fair = MB('tailwheel_fairing')
    zb = bottom(c.x) + 0.02
    for sy in (1, -1):
        y = sy * (w * 0.5 + 0.008)
        fair.box(V(c.x, y, (c.z + zb) * 0.5), (0.07, 0.006, zb - c.z + 0.03), 'Paint_Dark', bevel=0.002, segs=1)
    fair = fair.finish(sharp_angle=40)
    st = MB('tailwheel_axle')
    st.cyl(c + V(0, w * 0.5 + 0.012, 0), c - V(0, w * 0.5 + 0.012, 0), 0.007, 'Metal_Frame', n=10)
    return ob, fair, st.finish(sharp_angle=40)


def build_hooks():
    pts = {}
    for name in ('hook_nose', 'hook_cg'):
        ob = bpy.data.objects.new(name, None)
        ob.empty_display_type = 'PLAIN_AXES'
        ob.empty_display_size = 0.05
        ob.location = HOOK.copy()
        K.link(ob)
        pts[name] = ob.location.copy()
    return pts


def empty(name, p):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'PLAIN_AXES'
    ob.empty_display_size = 0.05
    ob.location = p
    K.link(ob)
    return ob


# ---------------------------------------------------------------------------------------------------
# Cockpit: reclined seat, controls, pilot, panel
# ---------------------------------------------------------------------------------------------------
HIP = V(0.97, 0, -0.215)
BACK = 48.0


def clamp_inside(bm, wall=0.013):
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
    c = V(hip.x + 0.13, 0, hip.z - 0.115)
    mb.box(c, (pan_len, width, 0.05), 'Seat', bevel=0.02, segs=2, rot=Euler((0, math.radians(-14), 0)))
    wb = waist if waist else width
    rings = []
    for k in range(7):
        t = k / 6
        cc = hip - f * 0.16 + u * (0.0 + back_h * t)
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
    pad = hip - f * 0.125 + u * (back_h * 0.48)
    mb.box(pad, (0.035, wb * 0.8, back_h * 0.9), 'Seat', bevel=0.014, segs=2, rot=rb)
    # headrest at the top of the back
    hr = hip - f * 0.12 + u * (back_h + 0.08)
    mb.box(hr, (0.06, 0.20, 0.14), 'Seat', bevel=0.025, segs=2, rot=rb)


def glider_stick(base, top_, name):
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


P0 = V(1.60, 0, 0.115)
P_TILT = 22.0


def build_front_panel(ctrl, pod, canopy, eye):
    p0 = P0
    F = RP.Frame(p0, P_TILT)
    outline = RP.clip_to_hull(F, RP.rounded_rect(0.40, 0.20, 0.03), [pod, canopy], margin=0.012, origin=(0.0, -0.02))
    slots = [
        dict(k='asi', u=-0.110, v=0.028, d=0.080, unit='km/h', max=300, step=20, minor=10, to=330,
             arcs=[[70, 175, 'g'], [175, 265, 'y']], red=265),
        dict(k='vsi', u=0.0, v=0.028, d=0.080, unit='m/s', max=5),
        dict(k='alt', u=0.110, v=0.028, d=0.080, unit='m'),
        dict(k='compass', u=-0.100, v=-0.055, d=0.056),
        dict(k='slip', u=0.0, v=-0.035, w=0.07, h=0.018),
        dict(k='com', u=0.105, v=-0.055, w=0.058, h=0.058),
    ]
    items = [dict(type='label', text='ASW 20', u=0.0, v=-0.075, size=0.008),
             dict(type='knob', u=0.035, v=-0.065, d=0.016), dict(type='knob', u=-0.035, v=-0.065, d=0.016)]
    RP.build(ctrl, p0, P_TILT, outline, slots=slots, items=items, style={'finish': 'black'}, eye=eye)
    # glare-shield coaming over the panel, out to the nose (dark anti-glare top)
    rows = []
    for k in range(7):
        X = lerp(p0.x + 0.03, 2.05, k / 6)
        zt = top(X)
        zc = min(0.205 - (X - p0.x) * 0.35, zt - 0.03)
        w = hull_y(X, zc) - 0.012
        row = []
        for j in range(15):
            a = math.pi * j / 14
            row.append(V(X, math.cos(a) * w, zc + math.sin(a) * 0.045))
        rows.append(row)
    ctrl.loft(rows, 'Panel', closed=False, smooth=True)
    return F


def build_cockpit():
    ck = MB('cockpit')
    seat(ck, HIP, BACK, width=0.34, waist=0.20, back_h=0.56)
    clamp_inside(ck.bm)
    return ck.finish(sharp_angle=40, wn=True)


FLAP_LEVER = V(1.17, 0, -0.06)      # knob of the flap lever, fully forward (notch 1, -9 deg)
FLAP_TRAVEL = 0.12


def build_controls(pod, canopy):
    ctrl = MB('controls_static')
    controls.ensure_materials()
    RP.ensure_materials()
    if 'Knob_Blue' not in MATS:
        B.make_mat('Knob_Blue', B.srgb('#1F5FB0'), rough=0.35)
        B.make_mat('Knob_Green', B.srgb('#1E8A3C'), rough=0.35)
        B.make_mat('Knob_Yellow', B.srgb('#E0B21A'), rough=0.35)
    eye = eye_of(HIP, BACK)
    # stick between the knees, its grip just above the thighs and as far from the shoulder as in the ASK 21
    # (it used to stand 0.09 m ahead of the hip, so the grip and the right hand sank into the belly)
    stick_base = V(1.25, 0, max(-0.335, bottom(1.25) + 0.02))
    stick, grip, axis = glider_stick(stick_base, V(1.19, 0, 0.06), 'stick')
    pilot.build_pilot('pilot_front', HIP, BACK,
                      hands={'R': ('stick', grip, axis), 'L': ('rest', HIP + V(0.25, 0.13, 0.13), None)},
                      feet={'L': V(1.80, 0.085, -0.155), 'R': V(1.80, -0.085, -0.155)}, knee_out=0.05,
                      elbow_out=0.06, rig=True)
    controls.pedals(ctrl, pilot.JOINTS['pilot_front'], bottom(1.86) + 0.015)
    # left wall: airbrake lever (blue), gear lever (black), trim (green) and the flap gate
    # (airbrakes and trim are nodes that move: airbrakes pulled back to open, trim back = nose up; the pilot's
    # left hand holds the airbrake lever while the brakes are out)
    yl = lambda X, Z: hull_y(X, Z) - 0.04  # noqa: E731
    X = 1.02
    controls.anim(lever_node('airbrake_lever', V(X - 0.06, yl(X, -0.16), -0.16), V(X, yl(X, -0.03) - 0.01, -0.03),
                             'Knob_Blue'), dict(src='airbrake', axis=(0, 1, 0), angle=-55))
    X = 0.86
    lever(ctrl, V(X - 0.05, yl(X, -0.17), -0.17), V(X + 0.01, yl(X, -0.06) - 0.012, -0.06), 'Btn_Black', r=0.018)
    X = 1.30
    controls.anim(lever_node('trim_lever', V(X - 0.03, yl(X, -0.18), -0.18), V(X, yl(X, -0.10) - 0.006, -0.10),
                             'Knob_Green', r=0.012), dict(src='trim', axis=(0, 1, 0), angle=-16))
    # console rail along the wall carrying the levers
    ctrl.box(V(1.04, yl(1.04, -0.14) + 0.022, -0.14), (0.56, 0.02, 0.05), 'Panel', bevel=0.006, segs=1)
    # flap gate: slotted plate with five notches (front = -9 deg ... rear = landing)
    gx0 = FLAP_LEVER.x
    gy = yl(gx0 - 0.06, -0.08) - 0.004
    ctrl.box(V(gx0 - FLAP_TRAVEL * 0.5, gy + 0.006, -0.085), (FLAP_TRAVEL + 0.06, 0.008, 0.05), 'Panel', bevel=0.004,
             segs=1)
    ctrl.box(V(gx0 - FLAP_TRAVEL * 0.5, gy + 0.0005, -0.08), (FLAP_TRAVEL + 0.012, 0.004, 0.008), 'Rubber',
             bevel=0.001, segs=1)
    for k in range(5):
        xk = gx0 - FLAP_TRAVEL * k / 4
        ctrl.box(V(xk, gy + 0.0005, -0.072), (0.008, 0.004, 0.014), 'Rubber', bevel=0.001, segs=1)
    fl = MB('flap_lever')
    base = V(gx0, gy, -0.08)
    knob = V(gx0, gy - 0.035, -0.055)
    fl.cyl(base + V(0, 0.004, 0), knob, 0.005, 'Metal_Frame', n=8)
    fl.lathe([(0.0, 0.0), (0.009, 0.0), (0.013, 0.01), (0.013, 0.03), (0.009, 0.038), (0.0, 0.04)], knob,
             (knob - base).normalized(), 'Btn_Black', n=14)
    flo = fl.finish(origin=base, sharp_angle=40)
    controls.anim(flo, dict(src='flapLever', move=(-FLAP_TRAVEL, 0, 0)))
    # yellow release knob on the left wall under the sill, ahead of the levers, where the strapped-in pilot
    # reaches it (under the panel it was some 88 cm from the shoulder, as in the ASK 21: the left hand holds it
    # through the launch); red canopy jettison further forward on the sill
    p = V(1.20, hull_y(1.20, -0.04) - 0.05, -0.04)
    controls.anim(lever_node('release_knob', p + V(0.04, 0, 0.0), p, 'Knob_Yellow', r=0.014),
                  dict(src='release', move=(-0.05, 0, 0)))
    ctrl.box(p + V(0.05, 0.03, 0.0), (0.03, 0.06, 0.03), 'Panel', bevel=0.006, segs=1)
    p = V(1.38, hull_y(1.38, -0.02) - 0.03, -0.015)
    lever(ctrl, p + V(0.0, 0.02, 0.0), p, 'Btn_Red', r=0.012)
    F1 = build_front_panel(ctrl, pod, canopy, eye)
    RP.leg_section(F1)
    K.print_joints('pilot_front', K.Ref((0.08, 0.10)))
    clamp_inside(ctrl.bm)
    return ctrl.finish(sharp_angle=40), eye, stick_base


# ---------------------------------------------------------------------------------------------------
def build_details(pod):
    det = MB('details')
    det.cyl(V(XTIP - 0.010, 0, ZTIP + 0.006), V(XTIP + 0.001, 0, ZTIP + 0.006), 0.010, 'Paint_Dark', n=14)
    for sy in (1, -1):
        X, Z = 2.10, -0.02
        ok, loc, nrm, _ = pod.ray_cast(V(X, sy * 1.0, Z), V(0, -sy, 0))
        if ok:
            det.cyl(loc - nrm * 0.002, loc + nrm * 0.002, 0.006, 'Metal_Frame', n=8)
    # no belly antenna: the VHF aerial sits inside the fin
    return det.finish(sharp_angle=50)


def build_asw20():
    pod = build_hull()
    canopy, cframe, _seal = split_canopy(pod)
    wing, tips, water = build_wing()
    tail = build_tail()
    elev = build_elevator()
    rud, raxis = build_rudder()
    gear, wheel = build_gear()
    doors = build_doors()
    well = build_well()
    twheel, tfair, taxle = build_tail_wheel()
    hooks = build_hooks()
    cockpit = build_cockpit()
    ctrl, eye, sb = build_controls(pod, canopy)
    det = build_details(pod)
    regs = K.decal_text(pod, REG, -1.50, 0.040, size=0.13, mat='Paint_Dark')
    comp = K.decal_text(tail, COMP, -3.90, 0.60, size=0.24, mat='Paint_Dark')
    K.make_eye(eye)
    for sy, name in ((1, 'tip_L'), (-1, 'tip_R')):
        empty(name, tips[sy])
    for sy, name in ((1, 'water_L'), (-1, 'water_R')):
        empty(name, water[sy])
    # flaps: source `flap` = deg, + trailing edge down; they follow the ailerons by 4.5 deg with full roll
    # ailerons: roll +1 (stick right) -> right aileron up; `flaperon` = droop in deg, + trailing edge down
    # (axes run inboard -> outboard, so the same signed angle moves both sides opposite ways)
    for nm, (ob, axis, org) in SURF.items():
        sgn = 1 if nm.endswith('L') else -1
        if nm.startswith('flap'):
            controls.anim(ob, dict(src='flap', axis=tuple(axis), angle=-1.0 * sgn),
                          dict(src='roll', axis=tuple(axis), angle=-4.5))
        else:
            controls.anim(ob, dict(src='roll', axis=tuple(axis), angle=-15.0),
                          dict(src='flaperon', axis=tuple(axis), angle=-1.0 * sgn))
        te = wpt(sgn * (2.5 if nm.startswith('flap') else 6.0), 1.0, 0.0) - org
        dz = (Matrix.Rotation(math.radians(-1.0 * sgn * 10), 3, axis) @ te).z - te.z
        print('ASW20 %-10s hinge axis (%.4f, %.4f, %.4f) origin %s; +10 deg flap/flaperon moves the TE %+.3f m in z'
              % (nm, *axis, g(org), dz))
    outside_report(['pilot', 'stick', 'pedal', 'panel_face', 'flap_lever', 'airbrake_lever', 'trim_lever', 'release_knob'])
    K.clearance(['pilot_front'], [bpy.data.objects.get('panel_face'), ctrl, pod, cockpit, canopy, well], ' (front)')
    K.clearance(['cockpit', 'controls_static'], [well], ' (well)')
    K.finalize([pod, cframe, wing, tail, cockpit, ctrl, det, well, tfair, taxle] + regs + comp, [canopy])
    align_rudder(rud, raxis)
    attach_wheel()
    nodes = {
        'stick': sb, 'eye_front': eye, 'elevator': V(HINGE_S, 0, ZS), 'wheel_tail': W_TAIL[0], 'gear': PIVOT,
        'hook_nose': hooks['hook_nose'], 'hook_cg': hooks['hook_cg'], 'tip_L': tips[1], 'tip_R': tips[-1],
        'water_L': water[1], 'water_R': water[-1], 'aileron_L': None, 'aileron_R': None, 'airbrake_L': None,
        'airbrake_R': None, 'flap_L': None, 'flap_R': None, 'gear_door_L': None, 'gear_door_R': None,
        'flap_lever': None,
    }
    K.required(nodes, drop=('throttle', 'throttle_brake', 'key'))
    gear_check()
    report(eye, tips, water)


def attach_wheel():
    """After K.finalize (which unparents everything): the main wheel rides on the gear node."""
    w, gr = bpy.data.objects['wheel_main'], bpy.data.objects['gear']
    pw = w.matrix_world.translation.copy()
    w.parent = gr
    w.matrix_parent_inverse = Matrix.Identity(4)
    w.location = pw - gr.location
    bpy.context.view_layer.update()


def pose_gear(r):
    """Pose for a retraction fraction r (0 down, 1 up) with the sim's timing (legs in the first 70 %,
    late doors in the last 30 %)."""
    for name, hinge, axis, ang, late in GEAR:
        x = (r - 0.7) / 0.3 if late else r / 0.7
        k = 0.0 if x <= 0 else 1.0 if x >= 1 else x * x * (3 - 2 * x)
        ob = bpy.data.objects[name]
        ob.matrix_world = Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(ang * k), 4, axis)
    bpy.context.view_layer.update()


def pose_surface(name, deg):
    ob, axis, org = SURF[name]
    ob.matrix_world = Matrix.Translation(org) @ Matrix.Rotation(math.radians(deg), 4, axis)


def g(p):           # Blender -> sim (x forward, y up, z right)
    return '(%.3f, %.3f, %.3f)' % (p.x, p.z, -p.y)


def gs(v):
    return '[%.4f, %.4f, %.4f]' % (v.x, v.z, -v.y)


def gear_check():
    """Gear up: what is left below the belly, and the lowest points there; the retract parts list."""
    pose_gear(1.0)
    worst = None
    low = None
    for nm in ('gear', 'wheel_main', 'gear_door_L', 'gear_door_R'):
        ob = bpy.data.objects[nm]
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            d = p.z - belly_z(p.x, min(abs(p.y), hull(p.x)[2] * 0.999))
            if nm.startswith('gear_door'):
                if low is None or p.z < low[0]:
                    low = (p.z, nm, p.copy())
                continue
            if worst is None or d < worst[0]:
                worst = (d, nm, p.copy())
    print('ASW20 gear up: deepest leg/wheel point %.3f m from the belly skin (%s at %s; > 0 = inside)' % (
        worst[0], worst[1], g(worst[2])))
    print('ASW20 gear up: lowest closed-door point %s (%s)' % (g(low[2]), low[1]))
    xb = W_MAIN[0].x
    print('ASW20 gear up: belly at the wheel station x %.3f: z %.3f (doors closed) -> lift from the gear-down '
          'contact %.3f m' % (xb, belly_z(xb, 0.0), belly_z(xb, 0.0) - (W_MAIN[0].z - W_MAIN[1])))
    pose_gear(0.0)
    print('ASW20 retract parts (model axes x fwd, y up, z right; angle = right-hand rule about the axis, gear '
          'down -> up; late = last 30 %):')
    for name, hinge, axis, ang, late in GEAR:
        print("ASW20 retract  { node: '%s', axis: %s, angle: %.1f%s }   // pivot %s" % (
            name, gs(axis), ang, ', late: true' if late else '', g(hinge)))


def report(eye, tips, water):
    print('ASW20 eye_front %s' % g(eye))
    for name, (c, R, w) in (('main', W_MAIN), ('tail', W_TAIL)):
        print('ASW20 wheel %-4s axle %s  contact %s  r %.3f' % (name, g(c), g(c - V(0, 0, R)), R))
    (cm, rm, _), (ct, rt, _) = W_MAIN, W_TAIL
    a_tail = math.degrees(math.atan2((ct.z - rt) - (cm.z - rm), cm.x - ct.x))
    print('ASW20 attitude on main + tail wheel: %.2f deg nose-UP' % a_tail)
    for sy, nm in ((1, 'L'), (-1, 'R')):
        print('ASW20 tip_%s lowest %s   water_%s %s' % (nm, g(tips[sy]), nm, g(water[sy])))
    print('ASW20 hook %s' % g(HOOK))
    print('ASW20 wing root LE %s  tip LE (7.5) %s' % (g(V(LE0, 0, ZLE0)), g(V(LE(7.5), 7.5, ZLE0 + 7.5 * math.tan(DIH)))))
    le, te = stab_le_te(0.0)
    print('ASW20 tailplane root LE %s TE %s chord %.3f, span %.2f; elevator hinge x %.3f' % (
        g(V(le, 0, ZS)), g(V(te, 0, ZS)), le - te, 2 * S_SPAN, HINGE_S))
    print('ASW20 fin LE base %s top %s; rudder hinge %s -> %s; rudder TE x %.3f' % (
        g(V(fin_le(0.13), 0, 0.13)), g(V(fin_le(ZS), 0, ZS)), g(V(*H_BOT[:1], 0, H_BOT[1])), g(V(H_TOP[0], 0, H_TOP[1])),
        RUD_TE))
    print('ASW20 fuselage length %.3f (nose %.3f to rudder TE %.3f)' % (XTIP - RUD_TE, XTIP, RUD_TE))
    # lowest tail point (rudder bottom, tail wheel, fairing)
    lo = None
    for o in bpy.context.scene.objects:
        if o.type != 'MESH':
            continue
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            if p.x < -3.0 and (lo is None or p.z < lo.z):
                lo = p.copy()
    print('ASW20 lowest point behind x -3.0: %s' % g(lo))
    a = math.degrees(math.atan2(lo.z - (cm.z - rm), cm.x - lo.x))
    print('ASW20 first tail contact when sitting back on the main wheel: %.2f deg nose-up' % a)


VIEWS = {
    'three_quarter_front': dict(loc=(11.5, 10.5, 5.0), target=(-0.8, 0.0, 0.3), lens=35, rotor=0, prop=0),
    'side': dict(loc=(-1.0, 19.0, 0.5), target=(-1.0, 0.0, 0.5), ortho=7.6, rotor=0, prop=0),
    'top': dict(loc=(-1.0, 0.0, 40.0), target=(-1.0, 0.0, 0.0), ortho=16.0, rotor=0, prop=0),
    'rear_three_quarter': dict(loc=(-12.0, -10.5, 5.0), target=(-0.8, 0.0, 0.4), lens=35, rotor=0, prop=0),
    'thumb': dict(extra=True, loc=(10.6, -11.5, 8.4), target=(-0.9, 0.0, -0.2), lens=36, rotor=0, prop=0),
    'front': dict(extra=True, loc=(30.0, 0.0, 0.5), target=(0.0, 0.0, 0.5), ortho=16.0, rotor=0, prop=0),
    'cockpit': dict(extra=True, loc=(2.0, 1.2, 1.1), target=(0.9, 0.0, 0.0), lens=30, rotor=0, prop=0),
    'tail_detail': dict(extra=True, loc=(-2.4, -2.6, 1.6), target=(-3.95, 0.0, 0.6), lens=35, rotor=0, prop=0),
    'nose_detail': dict(extra=True, loc=(3.8, -2.0, 0.3), target=(1.4, 0.0, 0.0), lens=40, rotor=0, prop=0),
    'tip_detail': dict(extra=True, loc=(8.4, 5.4, 0.5), target=(0.2, 7.3, 0.5), lens=55, rotor=0, prop=0),
    'pilot_eye': dict(extra=True, loc=(0.594, 0.0, 0.282), target=(2.0, 0.0, 0.10), lens=16, rotor=0, prop=0),
    'surfaces': dict(extra=True, loc=(-4.6, 5.4, 1.4), target=(0.0, 3.4, 0.2), lens=30, rotor=0, prop=0),
    'surfaces_low': dict(extra=True, loc=(-4.2, 4.6, -0.35), target=(0.0, 3.4, 0.25), lens=30, rotor=0, prop=0),
    'gear_side': dict(extra=True, loc=(0.2, 4.0, -0.45), target=(0.2, 0.0, -0.30), lens=40, rotor=0, prop=0),
    'gear_below': dict(extra=True, loc=(1.7, -1.9, -0.47), target=(0.2, 0.0, -0.28), lens=34, rotor=0, prop=0),
}
# camera views matching the reference photos (likeness check; see .claude/planeadores/asw20/refs)
VIEWS.update(json.loads(open(os.path.join(HERE, 'previews', 'asw20', 'photo_views.json')).read())
             if os.path.exists(os.path.join(HERE, 'previews', 'asw20', 'photo_views.json')) else {})


def _previews_posed():
    """Previews only (after the GLB export): stand the glider on its main and tail wheels and pose
    flaps (--flap), aileron droop (--ail), airbrakes (--airbrakes) and the gear (--gear-up)."""
    orig = B.render_previews

    def rp(scn):
        flap, ail = arg_f('--flap', 0.0), arg_f('--ail', 0.0)
        for nm in SURF:
            sgn = 1 if nm.endswith('L') else -1
            pose_surface(nm, -sgn * (flap if nm.startswith('flap') else ail))
        if '--airbrakes' in K.ARGV:
            for nm in ('airbrake_L', 'airbrake_R'):
                ob = bpy.data.objects[nm]
                ob.location += ab_normal(1 if nm.endswith('L') else -1) * ABRK_OUT
        pose_gear(1.0 if '--gear-up' in K.ARGV else 0.0)
        cm, rm, _ = W_MAIN
        ct, rt, _ = W_TAIL
        ang = math.atan2((ct.z - rt) - (cm.z - rm), cm.x - ct.x)
        if '--level' in K.ARGV:
            ang = 0.0
        piv = bpy.data.objects.new('preview_pivot', None)
        piv.location = cm - V(0, 0, rm)
        scn.collection.objects.link(piv)
        bpy.context.view_layer.update()
        for o in list(scn.collection.objects):
            if o is piv or o.type in ('CAMERA', 'LIGHT') or o.parent is not None:
                continue
            mw = o.matrix_world.copy()
            o.parent = piv
            o.matrix_parent_inverse = piv.matrix_world.inverted()
            o.matrix_world = mw
        piv.rotation_euler = (math.radians(arg_f('--bank', 0.0)), -ang, 0)
        bpy.context.view_layer.update()
        orig(scn)
    B.render_previews = rp


def list_glb_nodes(path):
    with open(path, 'rb') as f:
        data = f.read()
    clen, _ = struct.unpack_from('<II', data, 12)
    js = json.loads(data[20:20 + clen].decode('utf8'))
    nodes = js['nodes']
    parent = {}
    for i, n in enumerate(nodes):
        for ch in n.get('children', []):
            parent[ch] = nodes[i].get('name')
    print('ASW20 GLB %.2f MB, %d nodes, %d images' % (len(data) / 1e6, len(nodes), len(js.get('images', []))))
    for i, n in enumerate(nodes):
        ex = n.get('extras', {})
        tag = ' '.join('%s=%s' % (k, ex[k]) for k in ('wheel_r', 'anim') if k in ex)
        print('ASW20 node %-26s parent=%-12s %s' % (n.get('name'), parent.get(i, '-'), tag))


if __name__ == '__main__':
    _previews_posed()
    gz = W_MAIN[0].z - W_MAIN[1]
    K.run('asw20', build_asw20, LIVERY, views=VIEWS, glb=GLB, rest_ground=gz)
    if '--no-export' not in K.ARGV and os.path.exists(GLB):
        list_glb_nodes(GLB)
