"""
Robin DR400/180R "Remorqueur" glider tug for the Autogiro sim (glider family): exterior model of the
aeroplane that tows the gliders. Wood-and-fabric low-wing monoplane with the Jodel wing (flat centre
section with a forward root glove, tapered outer panels with 14 deg of dihedral carrying the ailerons),
fixed tricycle gear with spats, big forward-sliding canopy, cowled Lycoming O-360 with a fixed-pitch
two-blade propeller, all-moving tailplane with an anti-servo tab, tow hook under the rudder.
Seen mostly from behind at 40-60 m (the glider follows it) and close up on the take-off run: faithful
exterior, simple interior (seats, one pilot, dark panel).

Traced on Commons "Robin DR.400-180R Remorqueur (D-EJED) 03.JPG" (1920 px thumb, pure left side,
nose to the left): 250 px/m from the overall length 6.96 m (spinner tip px 107 -> fin top trailing
edge px 1850), which gives the published height 2.23 m (fin top px 260 -> ground px 816) as a check.
PHOTO FRAME: px (205, 540) = centre of the spinner back plate. Widths from the Commons three-view
"Dreiseitenansicht Robin DR 400.svg" (its views are not to one scale: lengths about 6 % long against
spans; used for widths and planform proportions only); dihedral break, tailplane span and track from
the rear photo "Robin DR400 02.JPG" (OO-VPE). References and comparisons in .claude/planeadores/dr400/.

Centre of gravity (sim contract): 27 % of the mean aerodynamic chord (wing root LE + 0.47 m), 0.15 m
below the propeller axis; it falls on Blender (0.08, 0, 0.10). Axes: +X nose, +Y left, +Z up, metres.

  blender -b -P blender/build_dr400.py -- [--previews] [--only VIEW,...] [--samples N]
                                          [--overlay yaw,cx,cz,ppm,w,h,side] [--overlay-out PNG]
                                          [--view az,el,ppm,w,h,u0,v0,x,y,z --overlay-out PNG]
Outputs: public/models/glider/dr400.glb, .claude/planeadores/dr400/dr400.blend and previews/*.png
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Euler, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import gyrokit as K  # noqa: E402
from gyrokit import B, E, V, MB, MATS, TAU, lerp, catmull, airfoil_ring, naca4, pilot, controls, PANEL  # noqa: E402

ROOT = os.path.dirname(HERE)
ARGV = B.ARGV
WORK = os.path.join(ROOT, '.claude', 'planeadores', 'dr400')
GLB = os.path.join(ROOT, 'public', 'models', 'glider', 'dr400.glb')

LIVERY = dict(body=('#F4F5F6', 0.0, 0.18), accent=('#E2531F', 0.0, 0.24), dark=('#2B2E33', 0.3, 0.32))
REG = 'EC-RMQ'                       # fictitious registration

# ---- photo frame (px of D-EJED 03, nose to the left) -> model -----------------------------------
PPM = 250.0
PX0, PY0 = 205.0, 540.0
DX, DZ = 1.838, 0.25                 # CG: root LE px 527 + 0.47 m, axis - 0.15 m -> (0.08, 0.10)


def mx(x):
    return (PX0 - x) / PPM + DX


def mz(y):
    return (PY0 - y) / PPM + DZ


def P(x, y, lat=0.0):
    return V(mx(x), lat, mz(y))


GROUND = mz(816)                     # tyre bottoms on the centre line
MAIN_X, MAIN_Y, MAIN_R = mx(727), 1.30, 0.19     # 380x150 tyres, track 2.60 m
NOSE_X, NOSE_R = mx(318), 0.18
NOSE_PIVOT_X = mx(345)               # steering axis of the nose leg (vertical)
PROP_C = P(183, 540)                 # blade plane on the axis
PROP_R = 0.915                       # 1.83 m fixed-pitch two-blader
HINGE_X = mx(1725)                   # rudder hinge (vertical)
STAB_PIV = P(1560, 518)              # stabilator pivot (27 % chord)
HOOK = P(1765, 648)

# ---- fuselage outline (photo px) ------------------------------------------------------------------
TOP_PX = [(212, 492), (230, 486), (250, 481), (300, 474), (350, 470), (400, 467), (466, 462), (480, 450),
          (500, 433), (530, 411), (560, 396), (600, 385), (650, 377), (700, 373), (750, 373), (800, 376),
          (850, 381), (900, 387), (950, 396), (1000, 404), (1050, 410), (1090, 414), (1110, 419), (1150, 428),
          (1200, 438), (1250, 452), (1300, 465), (1350, 474), (1400, 481), (1500, 493), (1600, 508),
          (1700, 524), (1720, 527)]
BOT_PX = [(212, 592), (225, 612), (245, 632), (270, 648), (300, 660), (350, 671), (400, 679), (450, 685),
          (527, 690), (700, 693), (950, 690), (1100, 685), (1200, 680), (1300, 675), (1400, 668), (1500, 660),
          (1600, 650), (1700, 637), (1720, 634)]
BELT_PX = [(212, 540), (300, 545), (466, 550), (1090, 550), (1300, 556), (1720, 582)]
W_PX = [(212, 0.37), (260, 0.44), (300, 0.48), (350, 0.52), (400, 0.55), (466, 0.57), (550, 0.58),
        (900, 0.575), (950, 0.55), (1100, 0.45), (1300, 0.32), (1500, 0.20), (1650, 0.11), (1720, 0.075)]
NT_PX = [(212, 2.2), (466, 2.4), (700, 2.3), (1100, 2.4), (1720, 2.2)]
NB_PX = [(212, 2.2), (350, 2.8), (527, 3.4), (1000, 3.3), (1400, 2.8), (1720, 2.4)]

X_NOSE = mx(212)
X_END = HINGE_X + 0.03               # tail cone ends just ahead of the rudder nose


def _fx(tab, conv):
    return B.hermite([mx(x) for x, _ in tab], [conv(v) for _, v in tab])


F_T = _fx(TOP_PX, mz)
F_B = _fx(BOT_PX, mz)
F_M = _fx(BELT_PX, mz)
F_W = _fx(W_PX, float)
F_NT = _fx(NT_PX, float)
F_NB = _fx(NB_PX, float)


def hull(X):
    zt, zb, w = F_T(X), F_B(X), max(F_W(X), 1e-3)
    h = zt - zb
    zm = min(max(F_M(X), zb + 0.15 * h), zt - 0.15 * h)
    return zt, zb, w, zm, F_NT(X), F_NB(X)


def hull_half(X, m=40):
    zt, zb, w, zm, nt, nb = hull(X)
    half = []
    for i in range(m + 1):
        a = 0.5 * math.pi * i / m
        half.append((w * math.sin(a) ** (2 / nt), zm + (zt - zm) * math.cos(a) ** (2 / nt)))
    for i in range(1, m + 1):
        a = 0.5 * math.pi * i / m
        half.append((w * math.cos(a) ** (2 / nb), zm - (zm - zb) * math.sin(a) ** (2 / nb)))
    return half


def hull_ring(X, n_half=36, scale=1.0, zc=None):
    h = E.resample2d(hull_half(X), n_half)
    zt, zb = h[0][1], h[-1][1]
    zc = 0.5 * (zt + zb) if zc is None else zc
    h = [(y * scale, zc + (z - zc) * scale) for y, z in h]
    return [V(X, y, z) for y, z in h] + [V(X, -y, z) for y, z in reversed(h[1:-1])]


def hull_y(X, Z):
    zt, zb, w, zm, nt, nb = hull(X)
    if Z >= zm:
        f = min(1.0, max(0.0, (Z - zm) / (zt - zm)))
        return w * max(0.0, 1 - f ** nt) ** (1 / nt)
    f = min(1.0, max(0.0, (zm - Z) / (zm - zb)))
    return w * max(0.0, 1 - f ** nb) ** (1 / nb)


# glazing: windscreen + sliding canopy + fixed rear window, one glass area from the cowl to px 1088
GLASS_PX = [(466, 463), (466, 300), (1092, 300), (1088, 414), (1080, 470), (1072, 545), (506, 545), (490, 518),
            (476, 488)]
SILL_Z = mz(545)


def poly(pts):
    return [(mx(x), mz(y)) for x, y in pts]


# ---------------------------------------------------------------------------------------------------
# Fuselage
# ---------------------------------------------------------------------------------------------------
def _line(y0, y1):
    """Livery line through photo heights y0 (px 150) and y1 (px 1800), extended to px 1900."""
    return lambda x: lerp(y0, y1, (x - 150) / 1650.0)


CHEAT = _line(576, 598)              # accent below
STRIPE = (_line(553, 572), _line(561, 580))


def livery_polys():
    lo = [(mx(150), mz(CHEAT(150))), (mx(1900), mz(CHEAT(1900))), (mx(1900), -2.0), (mx(150), -2.0)]
    st = [(mx(150), mz(STRIPE[0](150))), (mx(1900), mz(STRIPE[0](1900))), (mx(1900), mz(STRIPE[1](1900))),
          (mx(150), mz(STRIPE[1](150)))]
    return lo, st


def build_fuselage():
    xs = []
    x = X_NOSE
    while x > X_END + 0.02:
        xs.append(x)
        x -= 0.012 if x > X_NOSE - 0.08 else (0.03 if x > mx(560) else 0.045)
    xs.append(X_END)
    zc0 = PROP_C.z
    front = hull_ring(X_NOSE)
    mb = MB('fuselage')
    mb.loft([front] + [hull_ring(X) for X in xs[1:]], 'Paint_White', closed=True, cap1=True)
    fus = mb.finish(sharp_angle=60, recalc=False)
    # livery: accent below the cheat line, a thin accent stripe under the sill, accent cowling top
    lo, st = livery_polys()
    K.paint_poly(fus, lo, 'Paint_Accent')
    K.paint_poly(fus, st, 'Paint_Accent')
    cowl = [(mx(150), mz(519)), (mx(470), mz(519)), (mx(470), 2.0), (mx(150), 2.0)]
    K.paint_poly(fus, cowl, 'Paint_Accent')
    # cowling front: lip and dark intake recess round the spinner, closing the shell
    lip = hull_ring(X_NOSE + 0.004, scale=0.90, zc=zc0)
    recess = hull_ring(X_NOSE - 0.07, scale=0.78, zc=zc0)
    ib = MB('intake')
    ib.loft([lip, front], 'Paint_White', closed=True)
    ib.loft([recess, lip], 'Radiator', closed=True, cap0=True)
    intake = ib.finish(sharp_angle=60, recalc=False)
    fus = B.join_objects('fuselage', [fus, intake])
    bm = bmesh.new()
    bm.from_mesh(fus.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    B.mark_sharp(bm, 60)
    bm.to_mesh(fus.data)
    bm.free()
    return fus


def split_canopy(fus):
    glass = poly(GLASS_PX)
    bm = bmesh.new()
    bm.from_mesh(fus.data)
    K.bisect_poly(bm, glass)
    bm.to_mesh(fus.data)
    bm.free()
    return K.split_glass(fus, lambda c: PANEL.inside(glass, c.x, c.z), frame_r=0.007, frame_mat='Paint_White',
                         seal=False, thickness=0.012, name='canopy')


def bow(mb, x_of_z, r, mat, lift=0.007):
    """Canopy bow over the top: from the sill on one side to the other, on the hull surface."""
    pts = []
    for k in range(0, 41):
        a = math.pi * k / 40
        # parametrise by angle round the section: z from the sill to the top and down
        X = x_of_z(None)
        zt, zb, w, zm, nt, nb = hull(X)
        z = SILL_Z + (zt - SILL_Z) * math.sin(a) ** (2 / nt)
        X = x_of_z(z)
        zt, zb, w, zm, nt, nb = hull(X)
        z = SILL_Z + (zt - SILL_Z) * math.sin(a) ** (2 / nt)
        y = hull_y(X, z) * (1 if k < 20 else -1) if k != 20 else 0.0
        n = Vector((0, y, z - zm)).normalized() if (y or z != zm) else V(0, 0, 1)
        pts.append(V(X, y, z) + n * lift)
    mb.tube(pts, r, mat, n=8, cap=True)


def build_fuselage_details(fus):
    mb = MB('fus_details')
    # sliding-canopy bows: dark front bow behind the windscreen, light rear bow before the fixed window
    bow(mb, lambda z: mx(735), 0.011, 'Paint_Dark')

    def rear_x(z):
        if z is None:
            return mx(935)
        return mx(lerp(915, 952, max(0.0, min(1.0, (z - SILL_Z) / (mz(402) - SILL_Z)))))
    bow(mb, rear_x, 0.010, 'Paint_White')
    # wing-walk / step, static ports, fuel filler on the left cowl top? (no seams drawn: gyrokit rule 10)
    # exhaust: the O-360's long muffler pipe under the belly (photo px 420 -> 690)
    pts = [P(420, 690, 0.0), P(520, 698, 0.0), P(640, 708, 0.0), P(690, 711, 0.0)]
    mb.tube(catmull(pts, 4), 0.045, 'Steel_Exhaust', n=16, cap=True)
    mb.lathe([(0.045, 0.0), (0.03, 0.05), (0.0, 0.07)], P(690, 711), V(-1, 0, -0.08), 'Steel_Exhaust', n=16)
    for xp in (470, 620):
        mb.box(P(xp, 684), (0.03, 0.03, 0.06), 'Metal_Frame', bevel=0.006, segs=1)
    # tow-release cable conduit along the aft belly to the hook
    zb = [(xp, F_B(mx(xp)) - 0.025) for xp in range(1060, 1741, 40)]
    mb.tube(catmull([V(mx(xp), -0.06, z) for xp, z in zb], 3), 0.008, 'Metal_Frame', n=8, cap=True)
    # VHF blade antenna on the back (px 1195,440 -> 1283,337), swept back
    base, tip = P(1195, 440), P(1283, 337)
    ok_z = F_T(base.x)
    base.z = ok_z - 0.01
    rings = []
    for k in range(6):
        t = k / 5
        c = base.lerp(tip, t)
        ch = lerp(0.20, 0.05, t)
        rings.append([c + V(0.5 * ch, 0, 0), c + V(0, 0.008 * (1 - 0.6 * t), 0), c + V(-0.5 * ch, 0, 0),
                      c + V(0, -0.008 * (1 - 0.6 * t), 0)])
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True, smooth=False)
    # small whip under the belly (transponder) and the pitot under the left wing is in build_wing
    K.antenna(mb, V(mx(1000), 0.0, F_B(mx(1000)) + 0.01), (-0.3, 0, -1), length=0.12)
    # tug mirror on a stalk at the top of the windscreen (the tug pilot watches the glider in it)
    X = mx(585)
    zt = F_T(X)
    s0 = V(X, 0.22, zt - 0.06)
    s0.y = hull_y(X, s0.z) - 0.005
    s1 = s0 + V(0.03, 0.05, 0.13)
    mb.cyl(s0, s1, 0.007, 'Paint_Dark', n=8)
    mb.lathe([(0.0, -0.012), (0.055, -0.012), (0.058, 0.0), (0.055, 0.012), (0.0, 0.012)], s1 + V(0.01, 0, 0.03),
             V(-1, 0, 0), 'Paint_Dark', n=20)
    mb.cyl(s1 + V(0.0, 0, 0.03), s1 + V(-0.014, 0, 0.03), 0.05, 'Chrome', n=20)
    # red anti-collision beacon on the back behind the canopy (photo px 1134, 421)
    X = mx(1134)
    zt = F_T(X)
    mb.lathe([(0.0, 0.0), (0.040, 0.0), (0.040, 0.012), (0.034, 0.016), (0.0, 0.016)], V(X, 0, zt - 0.004),
             V(0, 0, 1), 'Paint_Dark', n=20)
    mb.lathe([(0.030, 0.0), (0.030, 0.018), (0.022, 0.034), (0.010, 0.042), (0.0, 0.044)], V(X, 0, zt + 0.012),
             V(0, 0, 1), 'Lens_Red', n=20)
    K.lamp_node('beacon', V(X, 0, zt + 0.012 + 0.044 + 0.025), 'red')
    # tow hook under the rudder: bracket from the tail-cone bottom, release body, ring throat
    hb = V(X_END + 0.02, 0, F_B(X_END) + 0.04)
    mb.box(hb + V(-0.02, 0, -0.03), (0.16, 0.05, 0.05), 'Metal_Frame', bevel=0.008, segs=1)
    mb.box(V(HOOK.x + 0.03, 0, HOOK.z + 0.03), (0.13, 0.05, 0.07), 'Paint_Dark', bevel=0.012, segs=2)
    mb.cyl(V(HOOK.x - 0.03, 0, HOOK.z + 0.03), V(HOOK.x - 0.05, 0, HOOK.z - 0.02), 0.012, 'Metal_Frame', n=8)
    mb.tube([V(HOOK.x - 0.05, -0.016, HOOK.z - 0.02), V(HOOK.x - 0.07, 0, HOOK.z - 0.04),
             V(HOOK.x - 0.05, 0.016, HOOK.z - 0.02)], 0.006, 'Metal_Frame', n=6)
    hook = bpy.data.objects.new('hook_tail', None)
    hook.empty_display_type = 'PLAIN_AXES'
    hook.empty_display_size = 0.05
    hook.location = V(HOOK.x - 0.05, 0, HOOK.z - 0.02)
    B.link(hook)
    return mb.finish(sharp_angle=50)


# ---------------------------------------------------------------------------------------------------
# Wing: flat centre section (span 5.40 m, chord 1.70 m, forward root glove), outer panels 1.66 m
# (projected) at 14 deg of dihedral tapering to 0.95 m, ailerons on the outer panels
# ---------------------------------------------------------------------------------------------------
LE_X = mx(527)                      # 0.55
CHORD = 1.70
TE_X = LE_X - CHORD
INC = math.radians(1.7)
LE_Z = -0.235
Y_BREAK = 2.70
OUT_SPAN = 1.58
DIH = math.radians(14.0)
TIP_CHORD = 0.95
TIP_LE_BACK = 0.30
GLOVE = (0.42, 0.57, 1.36)          # LE moved forward by 0.42 at the fuselage side, faded out at y 1.36
WT, WM, WP = 0.135, 0.018, 0.25     # NACA 23013.5-like
FWD = V(math.cos(INC), 0, math.sin(INC))
AIL_U = (0.035, 0.93)
AIL_TIP_C = 0.29
AIL_ROOT_C = 0.38
TIP_PAINT_Y = 3.95


def wring(le, chord, up, t, s_end=1.0, n=16, m=WM):
    return [le - FWD * (s * chord) + up * (z * chord) for s, z in airfoil_ring(n, t, m, WP, te_min=0.0025, s_end=s_end)]


def ctrl_ring(le, chord, up, t, s0, n=12, gap=0.008, m=WM):
    """Control surface section from chord fraction s0 (+gap) to the TE, with a round nose at s0."""
    s0g = s0 + gap / chord
    ss = [s0g + (1 - s0g) * (i / n) ** 1.15 for i in range(n + 1)]
    up_pts, lo_pts = [], []
    for s in ss:
        yc, yt = naca4(s, t, m, WP)
        yt = max(yt, 0.0025)
        up_pts.append(le - FWD * (s * chord) + up * ((yc + yt) * chord))
        lo_pts.append(le - FWD * (s * chord) + up * ((yc - yt) * chord))
    c0 = (up_pts[0] + lo_pts[0]) * 0.5
    r0 = (up_pts[0] - lo_pts[0]).length * 0.5
    nose = [c0 + FWD * (math.sin(math.pi * j / 6) * r0 * 0.9) + up * (math.cos(math.pi * j / 6) * r0)
            for j in range(1, 6)]
    return up_pts + lo_pts[::-1] + nose[::-1], c0


def panel_frame(sy):
    d = V(0, sy * math.cos(DIH), math.sin(DIH))
    up = FWD.cross(d).normalized()
    if up.z < 0:
        up = -up
    return d, up


def outer(u, sy):
    """LE point, chord and thickness of the outer panel at u (0 = break, 1 = tip)."""
    d, up = panel_frame(sy)
    L = OUT_SPAN / math.cos(DIH)
    le = V(LE_X - TIP_LE_BACK * u, sy * Y_BREAK, LE_Z) + d * (u * L)
    return le, lerp(CHORD, TIP_CHORD, u), lerp(WT, 0.12, u), up


def hinge_x(u):
    return lerp(TE_X + AIL_ROOT_C, TE_X + (CHORD - TIP_CHORD - TIP_LE_BACK) + AIL_TIP_C, u)


def s_hinge(u, sy):
    le, ch, t, up = outer(u, sy)
    return (le.x - hinge_x(u)) / ch


def build_wing():
    mb = MB('wing')
    up0 = V(-math.sin(INC), 0, math.cos(INC))
    ys = [-2.70, -2.45, -2.2, -1.9, -1.6, -1.36, -1.25, -1.1, -0.95, -0.8, -0.68, -0.57, -0.4, 0.0]
    ys = ys + [-y for y in reversed(ys[:-1])]
    rings = []
    for y in ys:
        g = max(0.0, min(1.0, (GLOVE[2] - abs(y)) / (GLOVE[2] - GLOVE[1])))
        g = g * g * (3 - 2 * g)
        ext = GLOVE[0] * g
        ch = CHORD + ext
        le = V(LE_X + ext, y, LE_Z) + V(0, 0, ext * math.sin(INC))
        rings.append(wring(le, ch, up0, WT * CHORD / ch))
    mb.loft(rings, 'Paint_White', closed=True)
    ail = {}
    for sy in (1, -1):
        u0, u1 = AIL_U
        us_a = [0.0, 0.2 * u0, u0]
        us_b = [lerp(u0, u1, k / 8) for k in range(9)]
        us_c = [u1, lerp(u1, 1.0, 0.5), 1.0]
        rings = []
        for u in us_a:
            le, ch, t, up = outer(u, sy)
            # the break section is shared with the centre section (same frame, so the shells weld)
            rings.append(wring(le, ch, up0 if u == 0.0 else up, t))
        for u in us_b:
            le, ch, t, up = outer(u, sy)
            rings.append(wring(le, ch, up, t, s_end=s_hinge(u, sy)))
        for u in us_c:
            le, ch, t, up = outer(u, sy)
            rings.append(wring(le, ch, up, t))
        # rounded tip: two shrinking rings outboard of the last section
        le, ch, t, up = outer(1.0, sy)
        d, _ = panel_frame(sy)
        for k, (dd, kc, kt) in enumerate(((0.035, 0.97, 0.80), (0.06, 0.88, 0.45))):
            rings.append(wring(le + d * dd - FWD * (ch * (1 - kc) * 0.35), ch * kc, up, t * kt))
        if sy < 0:
            rings = rings[::-1]
        mb.loft(rings, 'Paint_White', closed=True, cap0=(sy < 0), cap1=(sy > 0))
        # aileron
        am = MB('aileron_L' if sy > 0 else 'aileron_R')
        ar = []
        c0s = []
        for k in range(9):
            u = lerp(u0 + 0.004, u1 - 0.004, k / 8)
            le, ch, t, up = outer(u, sy)
            r, c0 = ctrl_ring(le, ch, up, t, s_hinge(u, sy))
            ar.append(r)
            c0s.append(c0)
        am.loft(ar, 'Paint_White', closed=True, cap0=True, cap1=True)
        axis = (c0s[-1] - c0s[0]).normalized()
        if axis.y < 0:
            axis = -axis
        org = (c0s[0] + c0s[-1]) * 0.5
        ob = am.finish(origin=org, sharp_angle=45)
        ail[sy] = (ob, axis)
    wing = mb.finish(sharp_angle=45)
    # accent wing tips (crisp boundary)
    for ob in [wing] + [a[0] for a in ail.values()]:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        for sy in (1, -1):
            co = Vector((0, sy * TIP_PAINT_Y, 0)) - ob.location
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=co,
                                   plane_no=V(0, 1, 0))
        bm.to_mesh(ob.data)
        bm.free()
        loc = ob.location.copy()
        K.repaint(ob, lambda c, loc=loc: abs(c.y + loc.y) > TIP_PAINT_Y, 'Paint_Accent')
    for sy, (ob, axis) in ail.items():
        controls.anim(ob, dict(src='roll', axis=tuple(round(a, 4) for a in axis), angle=-15 if sy > 0 else 15))
    return wing, ail


def build_wing_details():
    mb = MB('wing_details')
    for sy, kind, nav in ((1, 'red', 'navL'), (-1, 'green', 'navR')):
        le, ch, t, up = outer(1.0, sy)
        d, _ = panel_frame(sy)
        tip = le + d * 0.06 - FWD * (ch * 0.12)
        K.lamp(mb, tip, V(0.25, sy, 0.0), kind=kind, r=0.022, length=0.035)
        K.lamp_node(nav, tip + V(0.25, sy, 0).normalized() * 0.06)
        st = le + d * 0.06 - FWD * (ch * 0.55)
        K.lamp(mb, st, V(-0.3, sy, 0.0), kind='white', r=0.018, length=0.025)
        K.lamp_node('strobeL' if sy > 0 else 'strobeR', st + V(-0.3, sy, 0).normalized() * 0.05)
    # landing light in the left wing leading edge, outboard of the glove
    y = 2.05
    p = V(LE_X + 0.004, y, LE_Z + 0.01)
    mb.lathe([(0.0, -0.004), (0.065, -0.004), (0.065, 0.002), (0.0, 0.002)], p, V(1, 0, 0), 'Chrome', n=24)
    mb.lathe([(0.0, 0.002), (0.055, 0.002), (0.04, 0.012), (0.0, 0.016)], p, V(1, 0, 0), 'Lens_White', n=24)
    K.lamp_node('landing', p + V(0.05, 0, 0))
    # pitot under the left wing
    K.pitot(mb, V(LE_X - 0.25, 1.55, LE_Z - 0.10), (1, 0, 0), length=0.30, r=0.007)
    mb.box(V(LE_X - 0.30, 1.55, LE_Z - 0.06), (0.10, 0.012, 0.08), 'Metal_Frame', bevel=0.004, segs=1)
    return mb.finish(sharp_angle=50)


# ---------------------------------------------------------------------------------------------------
# Tail: fin with dorsal fillet, rudder (vertical hinge), all-moving tailplane with anti-servo tab
# ---------------------------------------------------------------------------------------------------
FIN_LE_PX = [(545, 1370), (505, 1395), (484, 1420), (476, 1450), (468, 1475), (455, 1505), (440, 1528),
             (425, 1550), (388, 1588), (340, 1625), (302, 1652), (280, 1664), (268, 1675), (262, 1690)]
RUD_TE_PX = [(262, 1850), (300, 1846), (350, 1839), (400, 1832), (450, 1826), (500, 1820), (550, 1812),
             (600, 1802), (625, 1792)]
FIN_TOP = mz(262)
F_FLE = B.hermite([mz(y) for y, _ in FIN_LE_PX], [mx(x) for _, x in FIN_LE_PX])
F_RTE = B.hermite([mz(y) for y, _ in RUD_TE_PX], [mx(x) for _, x in RUD_TE_PX])
RUD_BOT_H, RUD_BOT_T = mz(633), mz(616)     # rudder bottom at the hinge and at the trailing edge
STAB_SPAN = 1.65
STAB_LE, STAB_TE = mx(1505), mx(1722)
TAB_TE = mx(1745)


def build_fin():
    mb = MB('fin')
    zs = [mz(y) for y in (545, 520, 500, 488, 482, 476, 470, 462, 450, 435, 415, 390, 350, 310, 285, 272, 266, 262)]
    E.fin_loft(mb, zs, F_FLE, F_RTE, t=0.10, mat='Paint_White',
               s_end_fn=lambda z: (F_FLE(z) - (HINGE_X + 0.03)) / (F_FLE(z) - F_RTE(z)))
    fin = mb.finish(sharp_angle=45)
    cap = FIN_TOP - 0.16
    K.paint_band(fin, [E.plane_pts((-9, cap), (9, cap))], lambda c: c.z > cap, 'Paint_Accent')
    return fin


def rudder_h0(z):
    """Half thickness of the rudder at its nose: the fin's above the tail cone, the cone's below."""
    zc = mz(527)
    return lerp(0.034, 0.058, max(0.0, min(1.0, (zc - z) / (zc - mz(565)))))


def build_rudder():
    mb = MB('rudder')
    n = 12
    vs = [0.0, 0.03, 0.08, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.93, 0.98, 1.0]
    rings = []
    for v in vs:
        up, lo = [], []
        for i in range(n + 1):
            s = (i / n) ** 1.1
            zb = lerp(RUD_BOT_H, RUD_BOT_T, s)
            z = lerp(zb, FIN_TOP, v)
            xte = F_RTE(z)
            x = HINGE_X - s * (HINGE_X - xte)
            h = rudder_h0(z) * (1 - s) ** 0.9 + 0.003
            up.append(V(x, h, z))
            lo.append(V(x, -h, z))
        h0 = up[0].y
        z0 = up[0].z
        nose = [V(HINGE_X + math.sin(math.pi * j / 6) * h0 * 0.85, math.cos(math.pi * j / 6) * h0, z0) for j in
                range(1, 6)]
        rings.append(up + lo[::-1] + nose[::-1])
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    origin = V(HINGE_X, 0, mz(450))
    rud = mb.finish(origin=origin, sharp_angle=45)
    # hinges, tail light on the trailing edge low down (photo px 1808, 583)
    xb = MB('rudder_bits')
    for z in (mz(300), mz(420), mz(560)):
        xb.box(V(HINGE_X + 0.01, 0, z), (0.05, 0.02, 0.03), 'Metal_Frame', bevel=0.004, segs=1)
    zl = mz(583)
    tl = V(F_RTE(zl) - 0.004, 0, zl)
    K.lamp(xb, tl, V(-1, 0, 0), kind='white', r=0.014, length=0.022)
    bits = xb.finish(sharp_angle=45)
    cap = FIN_TOP - 0.16
    bm = bmesh.new()
    bm.from_mesh(rud.data)
    E.bisect_all(bm, [E.plane_pts((-9, cap - origin.z), (9, cap - origin.z))])
    bm.to_mesh(rud.data)
    bm.free()
    K.repaint(rud, lambda c: c.z + origin.z > cap, 'Paint_Accent')
    # the lower rudder closes the tail cone: the fuselage livery lines continue on it
    for pl in livery_polys():
        K.paint_poly(rud, [(x - origin.x, z - origin.z) for x, z in pl], 'Paint_Accent')
    rud = B.join_objects('rudder', [rud, bits])
    K.lamp_node('tail', tl + V(-0.045, 0, 0))
    return rud


def build_stab():
    mb = MB('elevator')
    loop_n = 14
    ys = [-STAB_SPAN, -1.635, -1.60, -1.54, -1.45, -1.2, -1.0, -0.6, -0.25, -0.08, 0.0]
    ys = ys + [-y for y in reversed(ys[:-1])]
    rings = []
    for y in ys:
        a = abs(y)
        te = STAB_TE if a > 0.10 else HINGE_X + 0.045
        le = STAB_LE
        k = 1.0
        if a > 1.45:                 # rounded tips in plan
            tt = (a - 1.45) / (STAB_SPAN - 1.45)
            k = max(0.08, math.sqrt(max(0.0, 1 - tt * tt)))
        ch = (le - te) * k
        lx = le - (le - te) * (1 - k) * 0.45
        rings.append([V(lx - s * ch, y, STAB_PIV.z + z * ch) for s, z in airfoil_ring(loop_n, 0.10, te_min=0.002)])
    mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
    # anti-servo tab (inboard part of the trailing edge) with its horn and push rod
    for sy in (1, -1):
        rings = []
        for y in (0.25, 1.0):
            rings.append([V(STAB_TE - 0.005 - s * (STAB_TE - TAB_TE), sy * y, STAB_PIV.z + z * 0.10)
                          for s, z in airfoil_ring(6, 0.10, te_min=0.0015)])
        mb.loft(rings, 'Paint_White', closed=True, cap0=True, cap1=True)
        mb.box(V(STAB_TE - 0.05, sy * 0.55, STAB_PIV.z + 0.03), (0.06, 0.006, 0.04), 'Metal_Frame', bevel=0.002,
               segs=1)
    # pivot torque tube stubs
    mb.cyl(STAB_PIV + V(0, -0.12, 0), STAB_PIV + V(0, 0.12, 0), 0.02, 'Metal_Frame', n=12)
    ob = mb.finish(origin=STAB_PIV, sharp_angle=45)
    controls.anim(ob, dict(src='pitch', axis=(0, 1, 0), angle=8))
    return ob


# ---------------------------------------------------------------------------------------------------
# Landing gear
# ---------------------------------------------------------------------------------------------------
def wing_low_z(x, y):
    """z of the wing lower surface at (x, y) in the centre section."""
    s = (LE_X - x) / CHORD
    yc, yt = naca4(min(max(s, 0.0), 1.0), WT, WM, WP)
    zc = LE_Z - s * CHORD * math.sin(INC)
    return zc + (yc - yt) * CHORD


def build_gear():
    mb = MB('main_gear')
    axle_z = GROUND + MAIN_R
    spats = []
    for sy in (1, -1):
        y = sy * MAIN_Y
        x = MAIN_X - 0.03
        top = wing_low_z(x, y) + 0.04
        # faired oleo leg: from the wing spar down into the spat
        K.leg_blade(mb, [V(x, y, top), V(x, y, axle_z + 0.15)], chord=0.065, thick=0.20, mat='Paint_White')
        mb.cyl(V(x + 0.02, y, axle_z + 0.17), V(x + 0.02, y, axle_z + 0.05), 0.03, 'Metal_Frame', n=12)
        # fairing where the leg meets the spat
        mb.sphere(V(x, y, axle_z + 0.15), 0.10, 'Paint_White', seg=20, rings=10, scale=(1.5, 0.55, 0.45))
        mb.cyl(V(MAIN_X, y - 0.10, axle_z), V(MAIN_X, y + 0.10, axle_z), 0.015, 'Metal_Frame', n=10)
        sp = K.spat('spat_L' if sy > 0 else 'spat_R', V(MAIN_X, y, axle_z), R=MAIN_R, front=0.31, back=0.73,
                    hw=0.125, top=0.01, lift=0.04, mat='Paint_White', tail_up=0.0, exp_top=2.2, belly=0.57)
        spats.append(sp)
        K.wheel('wheel_L' if sy > 0 else 'wheel_R', V(MAIN_X, y, axle_z), R=MAIN_R, w=0.15)
    gear = mb.finish(sharp_angle=40)
    return gear, spats


def build_nose_gear():
    axle = V(NOSE_X, 0, GROUND + NOSE_R)
    pivot = V(NOSE_PIVOT_X, 0, axle.z)
    nb = MB('nose_parts')
    top = F_B(NOSE_PIVOT_X) + 0.03
    # oleo leg (vertical, it is the steering axis), torque links, fork forward to the axle
    K.leg_blade(nb, [V(pivot.x + 0.01, 0, top), V(pivot.x, 0, axle.z + 0.22)], chord=0.075, thick=0.15,
                mat='Paint_White')
    nb.cyl(V(pivot.x, 0, axle.z + 0.24), V(pivot.x, 0, axle.z + 0.12), 0.025, 'Chrome', n=14)
    for sy in (1, -1):
        nb.tube([V(pivot.x, sy * 0.10, axle.z + 0.13), V(lerp(pivot.x, axle.x, 0.5), sy * 0.10, axle.z + 0.07),
                 V(axle.x, sy * 0.10, axle.z)], 0.0, 'Metal_Frame', n=12, square=(0.035, 0.018, 4), cap=True)
    nb.box(V(pivot.x, 0, axle.z + 0.13), (0.06, 0.22, 0.03), 'Metal_Frame', bevel=0.006, segs=1)
    nb.cyl(V(axle.x, -0.11, axle.z), V(axle.x, 0.11, axle.z), 0.013, 'Metal_Frame', n=10)
    parts = nb.finish(sharp_angle=40)
    whl = B.build_wheel('nose_tyre', axle, NOSE_R, 0.14, NOSE_R * 0.6)
    sp = K.spat('nose_spat', axle, R=NOSE_R, front=0.24, back=0.75, hw=0.12, top=0.02, lift=0.04,
                mat='Paint_White', tail_up=0.0, exp_top=2.2, belly=0.55)
    ob = B.join_objects('nose_wheel', [parts, whl, sp])
    pilot.set_origin(ob, pivot)
    # fairing of the leg into the cowling (static)
    fm = MB('nose_leg_fair')
    fm.sphere(V(pivot.x + 0.01, 0, F_B(pivot.x) + 0.01), 0.08, 'Paint_White', seg=18, rings=9, scale=(1.4, 0.8, 0.6))
    return ob, fm.finish(sharp_angle=50)


# ---------------------------------------------------------------------------------------------------
# Cabin (simple): seats, rear bench, floor, dark panel and glare shield, stick, pilot in the left seat
# ---------------------------------------------------------------------------------------------------
BACK = 18.0
HIP = V(0.04, 0.27, 0.03)
FLOOR_Z = -0.24


def build_cabin():
    mb = MB('cabin')
    seats = []
    for sy in (1, -1):         # (bucket_seat builds on the centre line: shift each seat out)
        tmp = MB('seat')
        E.bucket_seat(tmp, V(HIP.x, 0, HIP.z), BACK, width=0.44, headrest=False, base=True)
        s = tmp.finish()
        s.location.y = sy * HIP.y
        seats.append(s)
    # rear bench
    mb.box(V(-0.78, 0, -0.04), (0.45, 0.98, 0.10), 'Seat', bevel=0.03, segs=2)
    mb.box(V(-1.02, 0, 0.25), (0.10, 0.98, 0.55), 'Seat', bevel=0.03, segs=2, rot=Euler((0, math.radians(-15), 0)))
    # floor and rear bulkhead
    X0, X1 = 0.80, -1.15
    mb.box(V((X0 + X1) / 2, 0, FLOOR_Z), (X0 - X1, 1.0, 0.02), 'Interior')
    ring = hull_ring(X1, n_half=20, scale=0.97)
    mb.loft([ring, [p + V(-0.02, 0, 0) for p in ring]], 'Interior', closed=True, cap0=True, cap1=True)
    # instrument panel (plain, dark) and glare shield under the windscreen base
    tilt = math.radians(12)
    pc = V(0.70, 0, 0.27)
    mb.box(pc, (0.03, 1.02, 0.34), 'Panel', bevel=0.01, segs=2, rot=Euler((0, -tilt, 0)))
    mb.box(V(0.74, 0, 0.44), (0.16, 0.86, 0.03), 'Panel', bevel=0.012, segs=2, rot=Euler((0, math.radians(-8), 0)))
    for sy in (1, -1):
        for gy, gz in ((0.13, 0.33), (0.25, 0.33), (0.13, 0.22), (0.25, 0.22)):
            c = V(pc.x - 0.018, sy * gy, gz)
            mb.cyl(c, c + V(-0.008, 0, 0), 0.034, 'Metal_Frame', n=16)
            mb.cyl(c + V(-0.008, 0, 0), c + V(-0.0085, 0, 0), 0.029, 'Gauge_Face', n=16)
    # sticks (dual), throttle in the middle of the panel
    grips = {}
    for sy in (1, -1):
        base = V(0.34, sy * HIP.y, FLOOR_Z + 0.01)
        top = V(0.29, sy * HIP.y, 0.19)
        mb.cyl(base, top, 0.012, 'Paint_Dark', n=10)
        mb.lathe([(0.0, 0.0), (0.06, 0.0), (0.035, 0.06), (0.0, 0.07)], base, V(0, 0, 1), 'Seat', n=14)
        mb.cyl(top, top + V(-0.01, 0, 0.11), 0.017, 'Grip_Rubber', n=12)
        grips[sy] = (top + V(-0.005, 0, 0.06), V(-0.09, 0, 1).normalized())
    mb.box(V(0.66, 0, 0.12), (0.12, 0.04, 0.03), 'Paint_Dark', bevel=0.006, segs=1)
    cab = mb.finish(sharp_angle=40)
    return B.join_objects('cabin', [cab] + seats), grips


def build_pilot(grips):
    grip, axis = grips[1]
    pilot.build_pilot('pilot_front', HIP, BACK,
                      hands={'R': ('stick', grip, axis), 'L': ('rest', HIP + V(0.26, 0.10, 0.09), None)},
                      feet={'L': V(0.80, HIP.y + 0.12, FLOOR_Z + 0.06), 'R': V(0.80, HIP.y - 0.12, FLOOR_Z + 0.06)},
                      knee_out=0.05, elbow_out=0.08, helmet='open')
    b = math.radians(BACK)
    u = V(-math.sin(b), 0, math.cos(b))
    eye = HIP + u * pilot.SPINE + u * 0.13 + V(0.035, 0, 0.072) + V(0.077, 0, 0.007)
    return eye


# ---------------------------------------------------------------------------------------------------
def build_dr400():
    fus = build_fuselage()
    regs = E.build_registration(fus, REG, cx=mx(1135), cz=mz(612), size=0.30, mat='Decal_Black')
    canopy, cframe, _seal = split_canopy(fus)
    det = build_fuselage_details(fus)
    wing, ail = build_wing()
    wdet = build_wing_details()
    fin = build_fin()
    build_rudder()
    build_stab()
    gear, spats = build_gear()
    nose, nose_fair = build_nose_gear()
    K.build_prop(PROP_C, R=PROP_R, blades=2, hub='spinner', mat='Alu_Black', tip_mat='Decal_White', chord_k=1.15,
                 pitch=1.45, hub_r=0.14, hub_len=0.374, spinner_mat='Paint_White', tractor=True, tip_band=0.07)
    cabin, grips = build_cabin()
    eye = build_pilot(grips)
    K.make_eye(eye)
    K.clearance(['pilot_front'], [fus, canopy, cabin], ' (pilot)')
    K.finalize([fus, cframe, det, wing, wdet, fin, gear, nose_fair, cabin] + spats + regs, [canopy])
    g = lambda p: (round(p.x, 4), round(p.z, 4), round(-p.y, 4))   # noqa: E731
    req = {'prop': g(PROP_C), 'rudder': g(V(HINGE_X, 0, mz(450))), 'elevator': g(STAB_PIV),
           'aileron_L': None, 'aileron_R': None,
           'wheel_L': g(V(MAIN_X, MAIN_Y, GROUND + MAIN_R)), 'wheel_R': g(V(MAIN_X, -MAIN_Y, GROUND + MAIN_R)),
           'nose_wheel': g(V(NOSE_PIVOT_X, 0, GROUND + NOSE_R)), 'pilot_front': None, 'eye_front': g(eye),
           'hook_tail': None, 'airframe': None, 'windscreen': None}
    for n in ('lamp_navL', 'lamp_navR', 'lamp_tail', 'lamp_beacon_red', 'lamp_strobeL', 'lamp_strobeR',
              'lamp_landing'):
        req[n] = None
    B.REQUIRED = req


# ---------------------------------------------------------------------------------------------------
# Measurements for the sim (x forward, y up, z right)
# ---------------------------------------------------------------------------------------------------
def sim(p):
    return (p.x, p.z, -p.y)


def fmt(p):
    s = sim(p)
    return '(%.3f, %.3f, %.3f)' % s


def world_verts(names):
    out = []
    for n in names:
        ob = bpy.data.objects.get(n)
        if ob is None or ob.type != 'MESH':
            continue
        mw = ob.matrix_world
        out += [mw @ v.co for v in ob.data.vertices]
    return out


def report():
    lines = []
    pr = lines.append
    allv = world_verts([o.name for o in bpy.context.scene.objects if o.type == 'MESH' and not o.name.startswith('pilot')])
    xs = [v.x for v in allv]
    zs = [v.z for v in allv]
    ys = [v.y for v in allv]
    pr('span %.3f  length %.3f  height (ground to top) %.3f' % (max(ys) - min(ys), max(xs) - min(xs),
                                                                max(zs) - GROUND))
    pr('ground y %.3f' % GROUND)
    for n, R, c in (('wheel_L', MAIN_R, V(MAIN_X, MAIN_Y, GROUND + MAIN_R)),
                    ('wheel_R', MAIN_R, V(MAIN_X, -MAIN_Y, GROUND + MAIN_R)),
                    ('nose', NOSE_R, V(NOSE_X, 0, GROUND + NOSE_R))):
        pr('%s axle %s contact %s radius %.3f' % (n, fmt(c), fmt(c - V(0, 0, R)), R))
    pr('nose_wheel node (steering axis) %s' % fmt(bpy.data.objects['nose_wheel'].location))
    pr('prop hub %s radius %.3f' % (fmt(PROP_C), PROP_R))
    pr('hook_tail %s' % fmt(bpy.data.objects['hook_tail'].location))
    pr('eye_front %s' % fmt(bpy.data.objects['eye_front'].location))
    tips = [v for v in world_verts(['airframe', 'aileron_L', 'aileron_R']) if abs(v.y) > 4.0]
    for sy, side in ((1, 'left'), (-1, 'right')):
        tv = [v for v in tips if v.y * sy > 0]
        lo = min(tv, key=lambda v: v.z)
        hi = max(tv, key=lambda v: v.z)
        out = max(tv, key=lambda v: abs(v.y))
        pr('wing tip %s: lowest %s highest %s outermost %s' % (side, fmt(lo), fmt(hi), fmt(out)))
    tail = [v for v in world_verts(['airframe', 'rudder', 'elevator']) if v.x < -3.2]
    pr('tail lowest %s highest %s aft-most %s' % (fmt(min(tail, key=lambda v: v.z)), fmt(max(tail, key=lambda v: v.z)),
                                                  fmt(min(tail, key=lambda v: v.x))))
    # tailplane: planform integral of the stabilator (with the tab)
    n = 400
    area = 0.0
    mom = 0.0
    for i in range(n):
        y = STAB_SPAN * (i + 0.5) / n
        k = 1.0
        if y > 1.45:
            tt = (y - 1.45) / (STAB_SPAN - 1.45)
            k = max(0.08, math.sqrt(max(0.0, 1 - tt * tt)))
        ch = (STAB_LE - STAB_TE) * k + ((STAB_TE - TAB_TE) if 0.25 < y < 1.0 else 0.0)
        area += 2 * ch * STAB_SPAN / n
        mom += 2 * ch * ch * STAB_SPAN / n
    mac = mom / area
    pr('stabilator: span %.2f area %.3f m2 MAC %.3f  25%% MAC point %s pivot %s' % (
        2 * STAB_SPAN, area, mac, fmt(V(STAB_LE - 0.25 * mac, 0, STAB_PIV.z)), fmt(STAB_PIV)))
    # fin + rudder above the fuselage top line (exposed area)
    zt0 = F_T(HINGE_X)
    nz = 300
    area = 0.0
    sx = 0.0
    sz = 0.0
    mom = 0.0
    for i in range(nz):
        z = lerp(mz(478), FIN_TOP, (i + 0.5) / nz)
        le = F_FLE(z)
        te = F_RTE(z)
        ch = le - te
        dz = (FIN_TOP - mz(478)) / nz
        area += ch * dz
        sx += (le - 0.25 * ch) * ch * dz
        sz += z * ch * dz
        mom += ch * ch * dz
    pr('fin + rudder (above the dorsal line, z from %.3f to %.3f): area %.3f m2 MAC %.3f  25%% MAC point %s'
       ' (rudder hinge x %.3f, fuselage top at hinge %.3f)' % (mz(478), FIN_TOP, area, mom / area,
                                                              fmt(V(sx / area, 0, sz / area)), HINGE_X, zt0))
    # wing
    pr('wing: LE root x %.3f, chord %.2f, break |y| %.2f, tip chord %.2f, dihedral %.0f deg' % (
        LE_X, CHORD, Y_BREAK, TIP_CHORD, math.degrees(DIH)))
    txt = '\n'.join(lines)
    print('=== DR400 MEASUREMENTS (sim: x fwd, y up, z right) ===\n' + txt)
    with open(os.path.join(WORK, 'measures.txt'), 'w', encoding='utf8') as f:
        f.write(txt + '\n')


# ---------------------------------------------------------------------------------------------------
# Overlay from any direction (ortho), for the rear photo
# ---------------------------------------------------------------------------------------------------
def render_view(scn, path, az, el, ppm, size, uv0, m0):
    """Ortho view: az = deg round from straight behind (0) toward the right side (+), el = deg above.
    Model point m0 lands on picture pixel uv0."""
    B.setup_render(scn)
    scn.cycles.samples = 24
    scn.render.film_transparent = True
    w, h = size
    scn.render.resolution_x, scn.render.resolution_y = w, h
    cam = bpy.data.cameras.new('VCam')
    co = bpy.data.objects.new('VCam', cam)
    scn.collection.objects.link(co)
    scn.camera = co
    a, e = math.radians(az), math.radians(el)
    d = Vector((-math.cos(a) * math.cos(e), -math.sin(a) * math.cos(e), math.sin(e)))   # towards the camera
    fwd = -d
    right = fwd.cross(V(0, 0, 1)).normalized()
    up = right.cross(fwd).normalized()
    m0 = Vector(m0)
    tgt = m0 - right * ((uv0[0] - w / 2) / ppm) + up * ((uv0[1] - h / 2) / ppm)
    B.aim(co, tgt + d * 40.0, tgt, ortho=max(size) / ppm)
    sun = bpy.data.lights.new('VSun', 'SUN')
    sun.energy = 3.0
    so = bpy.data.objects.new('VSun', sun)
    so.rotation_euler = Euler((math.radians(40), 0, math.radians(200)), 'XYZ')
    scn.collection.objects.link(so)
    wd = bpy.data.worlds.new('VW')
    scn.world = wd
    try:
        wd.use_nodes = True
        wd.node_tree.nodes['Background'].inputs[0].default_value = (0.8, 0.8, 0.8, 1)
    except Exception:
        pass
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('rendered view', path)


VIEWS = {
    'three_quarter_front': dict(loc=(10.5, 9.0, 3.2), target=(-0.6, 0.0, 0.0), lens=33, prop=20),
    'side': dict(loc=(-1.2, 18.0, 0.3), target=(-1.2, 0.0, 0.3), ortho=7.6, prop=0),
    'top': dict(loc=(-1.0, 0.0, 30.0), target=(-1.0, 0.0, 0.0), ortho=16.0, prop=0),
    'front': dict(loc=(18.0, 0.0, 0.3), target=(0.0, 0.0, 0.3), ortho=9.4, prop=0),
    'rear': dict(loc=(-18.0, 0.0, 0.3), target=(0.0, 0.0, 0.3), ortho=9.4, prop=0),
    'rear_three_quarter': dict(loc=(-11.5, -8.5, 3.4), target=(-1.0, 0.0, 0.0), lens=35, prop=40),
    'tow_view': dict(loc=(-20.0, 0.0, 1.2), target=(0.0, 0.0, 0.3), lens=38, prop=40),
    'thumb': dict(extra=True, loc=(7.4, -8.0, 6.4), target=(-0.9, 0.0, -0.25), lens=38, prop=10),
    'cockpit': dict(extra=True, loc=(2.6, 2.2, 1.9), target=(0.0, 0.0, 0.1), lens=32, prop=0),
    'tail_detail': dict(extra=True, loc=(-6.6, -2.6, 0.8), target=(-4.0, 0.0, 0.1), lens=45, prop=0),
    'nose_detail': dict(extra=True, loc=(4.6, -2.6, 0.2), target=(1.3, 0.0, -0.2), lens=40, prop=15),
}


def main():
    scn = B.reset_scene()
    B.build_materials()
    pilot.ensure_materials()
    K.ensure_materials()
    controls.ensure_materials()
    K.set_paint('Paint_White', *LIVERY['body'])
    K.set_paint('Paint_Accent', *LIVERY['accent'])
    K.set_paint('Paint_Dark', *LIVERY['dark'])
    K.set_paint('Seat', '#3A3E45', 0.0, 0.8)
    build_dr400()
    for m in list(bpy.data.materials):
        if m.users == 0:
            bpy.data.materials.remove(m)
    B.check_normals()
    os.makedirs(WORK, exist_ok=True)
    try:
        bpy.context.preferences.filepaths.save_version = 0
    except Exception:
        pass
    try:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'dr400.blend'))
    except RuntimeError as ex:
        print('  !! could not save .blend:', ex)
    B.GLB_PATH = GLB
    if '--no-export' not in ARGV:
        B.export_glb()
        B.verify_glb(GLB)
    report()
    ov = K.arg('--overlay')
    if ov:
        f = [float(x) for x in ov.split(',')]
        out = K.arg('--overlay-out', os.path.join(WORK, 'overlay.png'))
        K.render_overlay(scn, out, f[0], (f[1], f[2]), f[3], (int(f[4]), int(f[5])), side=int(f[6]) if len(f) > 6 else -1)
        return
    vw = K.arg('--view')
    if vw:
        f = [float(x) for x in vw.split(',')]
        out = K.arg('--overlay-out', os.path.join(WORK, 'view.png'))
        render_view(scn, out, f[0], f[1], f[2], (int(f[3]), int(f[4])), (f[5], f[6]), (f[7], f[8], f[9]))
        return
    if B.DO_PREVIEWS:
        for v in VIEWS.values():
            v.setdefault('rotor', 0)
        B.PREVIEW_VIEWS = VIEWS
        B.PREVIEW_DIR = os.path.join(WORK, 'previews')
        _orig = B.setup_studio

        def studio(s):
            coll, cam = _orig(s)
            for o in coll.objects:
                if o.name.startswith('ground'):
                    o.location.z += GROUND + 1.05
            return coll, cam
        B.setup_studio = studio
        B.render_previews(scn)


if __name__ == '__main__':
    main()
