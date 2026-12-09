"""
Realistic crew (pilot and passenger) shared by every aircraft of the Flight World family.

Each person is a MakeHuman body (MPFB extension) with its game skeleton (53 bones, fingers included) and
skin weights, re-bound in a SEATED reference pose, dressed by this script: one-piece flight suit, gloves,
boots, harness and every headgear the aircraft styles use. One GLB per person:

    public/models/crew/<id>.glb

The simulator (src/core/aircraft/crew/) seats the figure on each aircraft from the joints of the baked
`pilot_front` / `pilot_rear` of its GLB (blender/pilot.py, rig=True), moves arms and legs with IK, closes
the fingers round each control and, in the cockpit view, hides the head: what is left is your own body.

Run headless:
    blender -b -P blender/build_crew.py -- [--only m1,f1] [--previews] [--views front,eye] [--gear headset,cap] [--bare]

Needs the MPFB extension (Edit > Preferences > Get Extensions > "MPFB"; code GPL v3, what it generates is
CC0). Frame of the GLB (Blender): +X forward, +Y left, +Z up, metres, origin on the midpoint of the hip
joints (the H-point of the seat); glTF export is +Y up.

Nodes of the GLB (all skinned to the same armature `crew_rig`):
    head       skin of head and neck (hidden in first person)      eyes       eyeballs
    hands      bare hands (styles without gloves)                  gloves     flight gloves
    suit       overall: Crew_Suit (top) / Crew_Suit2 (legs) / Crew_Trim (collar, zip, cuffs, pockets)
    boots      boots (Crew_Boot, Crew_Sole)                        harness    4-point harness
    gear_*     headgear, rigid on the head bone: gear_helmet (open-face helmet with headset and mic),
               gear_headset, gear_cap, gear_sunhat, gear_leather (1930s helmet + goggles), gear_full
               (full-face helmet), gear_glasses (sunglasses)
Extras of the armature object: `crew` (JSON) with the measures the simulator needs (eye, joints, hand
frames, finger hinge axes).
"""
import bpy, bmesh, math, os, sys, json
from mathutils import Vector, Matrix, Quaternion, noise
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import build_autogiro as B  # noqa: E402
from build_autogiro import V, MB, MATS, lerp  # noqa: E402

ROOT = os.path.dirname(HERE)
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'crew')
PREVIEW_DIR = os.path.join(HERE, 'previews', 'crew')
ARGV = B.ARGV
X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)


def arg(name, default=None):
    if name in ARGV:
        i = ARGV.index(name)
        if i + 1 < len(ARGV):
            return ARGV[i + 1]
    return default



# ---------------------------------------------------------------------------
# The seat dummy of blender/pilot.py: every aircraft was laid out around it, so the people are scaled
# to its sitting height (hip joint -> eye) and posed like it
# ---------------------------------------------------------------------------
HIP_TO_EYE = math.hypot(0.709, 0.112)     # upright dummy: eye 0.709 above and 0.112 ahead of the H-point
BACK_REF = 18.0                           # recline of the bind pose (the aircraft go from 10 to 38 deg)
ANKLE_REF = V(0.66, 0.16, -0.13)          # left ankle (right: mirrored), from the H-point
WRIST_REF = {'l': V(0.13, 0.27, 0.23), 'r': V(0.21, -0.045, 0.19)}   # throttle on the left wall, centre stick
KNEE_OUT = 0.07
ELBOW_OUT = 0.12
# MakeHuman's default arms are short for the dummy's reach (upper arm 0.295, forearm 0.265): with shorter ones
# a pilot flies with the arms straight in the roomier cockpits. Each unit of these targets adds some 7 cm
# (0.073 upper arm, 0.067 forearm); the people who still fall short get their own weights in `targets`.
ARM_TARGETS = {'measure-upperarm-length-incr': 0.6, 'measure-lowerarm-length-incr': 0.2}
FINGER_CURL = (22.0, 26.0, 18.0)          # relaxed hand of the bind pose (deg per joint)

# ---------------------------------------------------------------------------
# People. macro: MakeHuman macro sliders (gender 0 woman .. 1 man; age 0.5 = 25 years, 0.75 = 57;
# race weights add up to 1); targets: extra MakeHuman targets (name -> weight)
# ---------------------------------------------------------------------------
PEOPLE = {
    'm1': dict(macro=dict(gender=1.0, age=0.60, muscle=0.55, weight=0.50, proportions=0.60, height=0.55,
                          race=dict(caucasian=1.0, asian=0.0, african=0.0)),
               targets={'head-square': 0.35, 'nose-hump-incr': 0.3, 'chin-width-incr': 0.3},
               skin='#C08E6C', lips='#9A5B50', hair='#2A211B', eyes='#4A3524', hair_thick=0.010),
    'm2': dict(macro=dict(gender=1.0, age=0.74, muscle=0.40, weight=0.68, proportions=0.50, height=0.50,
                          race=dict(caucasian=1.0, asian=0.0, african=0.0)),
               targets={'head-round': 0.5, 'head-fat-incr': 0.4, 'nose-point-width-incr': 0.4,
                        'measure-upperarm-length-incr': 0.70, 'measure-lowerarm-length-incr': 0.33},
               skin='#C99A7E', lips='#A0645A', hair='#8C8C88', eyes='#5E7186', hair_style='bald'),
    'm3': dict(macro=dict(gender=1.0, age=0.54, muscle=0.70, weight=0.45, proportions=0.70, height=0.60,
                          race=dict(caucasian=0.0, asian=0.0, african=1.0)),
               targets={'head-oval': 0.3},
               skin='#6B4630', lips='#5A3A32', hair='#0F0D0C', eyes='#2A1B12', hair_thick=0.005),
    'm4': dict(macro=dict(gender=1.0, age=0.52, muscle=0.45, weight=0.38, proportions=0.50, height=0.50,
                          race=dict(caucasian=0.2, asian=0.8, african=0.0)),
               targets={'head-triangular': 0.3},
               skin='#C9A27C', lips='#9C6258', hair='#14110F', eyes='#2E1F15', hair_thick=0.012),
    'f1': dict(macro=dict(gender=0.0, age=0.56, muscle=0.50, weight=0.42, proportions=0.60, height=0.55,
                          cupsize=0.4, race=dict(caucasian=1.0, asian=0.0, african=0.0)),
               targets={'head-oval': 0.4, 'measure-upperarm-length-incr': 0.63, 'measure-lowerarm-length-incr': 0.60},
               skin='#D2A283', lips='#A9605A', hair='#5A3A22', eyes='#5F7A54', ponytail=True, hair_thick=0.014),
    'f2': dict(macro=dict(gender=0.0, age=0.66, muscle=0.45, weight=0.55, proportions=0.50, height=0.45,
                          cupsize=0.45, race=dict(caucasian=0.6, asian=0.0, african=0.4)),
               targets={'head-round': 0.3, 'measure-upperarm-length-incr': 0.74, 'measure-lowerarm-length-incr': 0.65},
               skin='#A9754F', lips='#7E4A40', hair='#1A1412', eyes='#3A2718', ponytail=True, hair_thick=0.015),
    'f3': dict(macro=dict(gender=0.0, age=0.50, muscle=0.55, weight=0.36, proportions=0.65, height=0.62,
                          cupsize=0.35, race=dict(caucasian=0.25, asian=0.75, african=0.0)),
               targets={'head-triangular': 0.25, 'measure-lowerarm-length-incr': 0.57},
               skin='#D4AC88', lips='#A8645C', hair='#15110F', eyes='#33221A', hair_style='bob', hair_thick=0.015),
}


# ---------------------------------------------------------------------------
# Materials (the simulator recolours them by name: src/core/aircraft/crew/outfits.ts)
# ---------------------------------------------------------------------------
def ensure_materials(spec):
    def mk(name, hexcol, **kw):
        if name in MATS:
            bpy.data.materials.remove(MATS.pop(name))
        B.make_mat(name, B.srgb(hexcol), **kw)
    mk('Crew_Skin', spec['skin'], rough=0.55)
    mk('Crew_Lips', spec['lips'], rough=0.45)
    mk('Crew_Hair', spec['hair'], rough=0.75)
    mk('Crew_Nail', '#D9B5A6', rough=0.3)
    mk('Crew_EyeWhite', '#E9E4DC', rough=0.2)
    mk('Crew_Iris', spec.get('eyes', '#4A3524'), rough=0.2)
    mk('Crew_Pupil', '#0A0808', rough=0.1)
    mk('Crew_Shirt', '#D8D6CF', rough=0.9)
    mk('Crew_Zip', '#15181C', rough=0.5)
    mk('Crew_Belt', '#1D232C', rough=0.8)
    mk('Crew_GlovePalm', '#2A2723', rough=0.7)
    mk('Crew_Headset', '#3B4A40', rough=0.45)
    mk('Crew_Cap', '#D8CCB0', rough=0.9)
    mk('Crew_Suit', '#2C3542', rough=0.86)
    mk('Crew_Suit2', '#2C3542', rough=0.86)
    mk('Crew_Trim', '#1D232C', rough=0.9)
    mk('Crew_Glove', '#17181A', rough=0.62)
    mk('Crew_Boot', '#231E1A', rough=0.55)
    mk('Crew_Sole', '#0E0E0E', rough=0.9)
    mk('Crew_Harness', '#B3141F', rough=0.75)
    mk('Crew_Buckle', '#C9CCD0', metal=1.0, rough=0.24)
    mk('Crew_Helmet', '#F3F3F1', rough=0.12, coat=1.0)
    mk('Crew_Stripe', '#C8102E', rough=0.18)
    mk('Crew_Lens', '#2E3A48', metal=0.85, rough=0.04)
    mk('Crew_Frame', '#C9CCD0', metal=1.0, rough=0.24)
    mk('Crew_Plastic', '#1D1F22', rough=0.5)
    mk('Crew_Leather', '#4A2E1C', rough=0.55)
    mk('Crew_Foam', '#0E0E0F', rough=1.0)
    mk('Crew_Pad', '#2B2D31', rough=0.95)
    # (the visor of the helmets: the simulator draws it as glass, like the windscreens)
    mk('Crew_Shield', '#27303A', rough=0.05, alpha=0.30)


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def frame(d, n):
    """Orthonormal basis (columns): d, n made perpendicular to d, d x n."""
    d = Vector(d).normalized()
    n = Vector(n)
    n = (n - d * n.dot(d)).normalized()
    return Matrix((d, n, d.cross(n))).transposed()


def activate(ob, mode='OBJECT'):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    if bpy.context.object and bpy.context.object.mode != mode:
        bpy.ops.object.mode_set(mode=mode)


def group_centroid(ob, name):
    g = ob.vertex_groups[name].index
    acc, n = Vector(), 0
    for v in ob.data.vertices:
        if any(e.group == g for e in v.groups):
            acc += v.co
            n += 1
    return acc / max(n, 1)


def group_weights(ob, names, thresh=0.0):
    """vertex index -> summed weight in the groups `names` (missing groups ignored)."""
    idx = {ob.vertex_groups[n].index for n in names if n in ob.vertex_groups}
    out = {}
    for v in ob.data.vertices:
        w = sum(e.weight for e in v.groups if e.group in idx)
        if w > thresh:
            out[v.index] = w
    return out


# ---------------------------------------------------------------------------
# Person: MakeHuman body + game skeleton, in the aircraft frame, scaled to the dummy
# ---------------------------------------------------------------------------
def make_person(pid, spec):
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService
    macro = TargetService.get_default_macro_info_dict()
    for k, v in spec['macro'].items():
        macro[k] = dict(v) if isinstance(v, dict) else v
    body = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True,
                                     feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    for name, w in dict(ARM_TARGETS, **spec.get('targets', {})).items():
        path = TargetService.target_full_path(name)
        if not path:
            print('  !! target not found:', name)
            continue
        TargetService.load_target(body, path, weight=w, name=name)
    TargetService.bake_targets(body)
    arm = HumanService.add_builtin_rig(body, 'game_engine', import_weights=True)
    body.name = 'body'
    arm.name = 'crew_rig'
    arm.data.name = 'crew_rig'
    # human frame (front -Y, left +X) -> aircraft frame (front +X, left +Y), scaled to the dummy
    eye = (group_centroid(body, 'joint-l-eye') + group_centroid(body, 'joint-r-eye')) * 0.5
    hip = (arm.data.bones['thigh_l'].head_local + arm.data.bones['thigh_r'].head_local) * 0.5
    s = HIP_TO_EYE / (eye - hip).length
    M = Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Scale(s, 4) @ Matrix.Translation(-hip)
    for ob in (arm, body):
        if (ob.matrix_world - Matrix.Identity(4)).median_scale > 1e-6 and ob is arm:
            print('  !! armature object is not at identity:', ob.matrix_world)
    arm.data.transform(M)
    body.data.transform(M)
    body.data.update()
    info = dict(eyes_rest={})
    for sd in ('l', 'r'):
        g = body.vertex_groups['helper-%s-eye' % sd].index
        pts = [v.co for v in body.data.vertices if any(e.group == g for e in v.groups)]
        lo = Vector([min(q[i] for q in pts) for i in range(3)])
        hi = Vector([max(q[i] for q in pts) for i in range(3)])
        info['eyes_rest'][sd] = ((lo + hi) * 0.5, (hi.y - lo.y) * 0.5)
    bl = arm.data.bones
    seg = lambda a, b: (bl[b].head_local - bl[a].head_local).length
    print('  %s: scale %.3f -> stature %.2f m; upper arm %.3f forearm %.3f thigh %.3f shin %.3f shoulders %.3f hips %.3f' % (
        pid, s, body.dimensions.z, seg('upperarm_l', 'lowerarm_l'), seg('lowerarm_l', 'hand_l'), seg('thigh_l', 'calf_l'),
        seg('calf_l', 'foot_l'), bl['upperarm_l'].head_local.y, bl['thigh_l'].head_local.y))
    return body, arm, info


# ---------------------------------------------------------------------------
# Seated bind pose
# ---------------------------------------------------------------------------
def ik2(root, target, l1, l2, pole):
    d = target - root
    dist = min(max(d.length, abs(l1 - l2) + 1e-3), (l1 + l2) * 0.999)
    dn = d.normalized()
    ca = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
    sa = math.sqrt(1 - ca * ca)
    p = pole - dn * pole.dot(dn)
    p = p.normalized() if p.length > 1e-6 else Z
    return root + dn * (l1 * ca) + p * (l1 * sa), root + dn * dist


def pose_seated(arm):
    """Pose the armature like the seat dummy (back BACK_REF, feet on the pedals, right hand on a centre
    stick, left hand on a throttle on the left wall, relaxed fingers). Returns the hand frames."""
    bones = arm.data.bones
    rest = {b.name: b.matrix_local.to_3x3() for b in bones}
    head = {b.name: b.head_local.copy() for b in bones}
    activate(arm, 'POSE')
    pb = arm.pose.bones
    for p in pb:
        p.rotation_mode = 'QUATERNION'

    def set_abs(name, R):
        bpy.context.view_layer.update()
        M = R.to_4x4()
        M.translation = pb[name].matrix.translation.copy()
        pb[name].matrix = M
        bpy.context.view_layer.update()

    def cur(name):
        bpy.context.view_layer.update()
        return pb[name].matrix.translation.copy()

    b = math.radians(BACK_REF)
    lean = Matrix.Rotation(-b, 3, 'Y')               # +Z tips toward -X (back)
    set_abs('pelvis', lean @ rest['pelvis'])
    # the head stays level: the neck gives back the recline
    set_abs('neck_01', Matrix.Rotation(-b * 0.45, 3, 'Y') @ rest['neck_01'])
    set_abs('head', rest['head'])
    out = {}
    for s, sy in (('l', 1.0), ('r', -1.0)):
        # --- leg: hip -> knee -> ankle, the knee is a hinge on the lateral axis
        hp, kn0, an0 = head['thigh_' + s], head['calf_' + s], head['foot_' + s]
        l1, l2 = (kn0 - hp).length, (an0 - kn0).length
        root = cur('thigh_' + s)
        tgt = Vector((ANKLE_REF.x, sy * ANKLE_REF.y, ANKLE_REF.z))
        knee, ankle = ik2(root, tgt, l1, l2, Z + X * 0.3 + Y * sy * KNEE_OUT * 4)
        hinge = (knee - root).cross(ankle - knee).normalized()
        set_abs('thigh_' + s, frame(knee - root, hinge) @ frame(kn0 - hp, Y).inverted() @ rest['thigh_' + s])
        set_abs('calf_' + s, frame(ankle - knee, hinge) @ frame(an0 - kn0, Y).inverted() @ rest['calf_' + s])
        # foot: the sole square to the shin, 9 deg toes up (as the dummy's boot)
        down = (ankle - knee).normalized()
        fwd = (X - down * X.dot(down)).normalized()
        sole = (fwd * 0.95 + Z * 0.15).normalized()
        set_abs('foot_' + s, frame(sole, Y) @ frame(X, Y).inverted() @ rest['foot_' + s])
        # --- arm: shoulder -> elbow -> wrist, the elbow is a hinge
        sh0, el0, wr0 = head['upperarm_' + s], head['lowerarm_' + s], head['hand_' + s]
        l1, l2 = (el0 - sh0).length, (wr0 - el0).length
        root = cur('upperarm_' + s)
        elbow, wrist = ik2(root, WRIST_REF[s], l1, l2, -Z - X * 0.4 + Y * sy * ELBOW_OUT * 4)
        hinge = (elbow - root).cross(wrist - elbow).normalized()
        hinge0 = (el0 - sh0).cross(wr0 - el0).normalized()
        set_abs('upperarm_' + s, frame(elbow - root, hinge) @ frame(el0 - sh0, hinge0).inverted() @ rest['upperarm_' + s])
        set_abs('lowerarm_' + s, frame(wrist - elbow, hinge) @ frame(wr0 - el0, hinge0).inverted() @ rest['lowerarm_' + s])
        # --- hand: in line with the forearm, thumb side up ("handshake")
        mid0 = head['middle_01_' + s]
        across0 = head['index_01_' + s] - head['pinky_01_' + s]
        f_rest = frame(mid0 - wr0, across0)
        f_tgt = frame(wrist - elbow, Z)
        delta = f_tgt @ f_rest.inverted()
        set_abs('hand_' + s, delta @ rest['hand_' + s])
        # palm direction of the rest hand: toward the body (arms hang beside the thighs)
        palm0 = (mid0 - wr0).cross(across0).normalized()
        if palm0.dot(Y * sy) > 0:
            palm0 = -palm0
        for finger in ('index', 'middle', 'ring', 'pinky'):
            d0 = head['%s_02_%s' % (finger, s)] - head['%s_01_%s' % (finger, s)]
            h0 = d0.cross(palm0).normalized()                  # turning about it closes the finger
            ang = 0.0
            for k in (1, 2, 3):
                ang += math.radians(FINGER_CURL[k - 1])
                name = '%s_%02d_%s' % (finger, k, s)
                set_abs(name, delta @ Matrix.Rotation(ang, 3, h0) @ rest[name])
        out[s] = dict(palm=(delta @ palm0).normalized(), sole=sole.copy())
    bpy.context.view_layer.update()
    activate(arm, 'OBJECT')
    return out


def rebind(arm, meshes):
    """Make the current pose the rest pose, keeping the skinned meshes as they are posed."""
    for ob in meshes:
        B.apply_mods(ob)                 # armature (and the mask that hides the helpers) baked in
        ob.data.update()
    activate(arm, 'POSE')
    bpy.ops.pose.armature_apply(selected=False)
    activate(arm, 'OBJECT')
    for ob in meshes:
        skin_to(ob, arm)


def add_twist(arm, body):
    """Forearm twist bones `lowerarm_twist_<s>`: children of the forearm, on its axis. The skin of the forearm
    goes over to them toward the wrist, so that turning the hand twists the forearm along its length (and the
    cuff turns with the wrist) instead of wringing the wrist inside the sleeve."""
    activate(arm, 'EDIT')
    eb = arm.data.edit_bones
    for s in 'lr':
        lo, hand = eb['lowerarm_' + s], eb['hand_' + s]
        b = eb.new('lowerarm_twist_' + s)
        b.head = lo.head.lerp(hand.head, 0.5)
        b.tail = hand.head
        b.roll = lo.roll
        b.parent = lo
        b.use_connect = False
        b.use_deform = True
    activate(arm, 'OBJECT')
    bones = arm.data.bones
    for s in 'lr':
        E, W = bones['lowerarm_' + s].head_local.copy(), bones['hand_' + s].head_local.copy()
        ax = W - E
        L = ax.length
        ax /= L
        gl_ = body.vertex_groups['lowerarm_' + s]
        gt = body.vertex_groups.new(name='lowerarm_twist_' + s)
        for v in body.data.vertices:
            w = next((e.weight for e in v.groups if e.group == gl_.index), 0.0)
            if w <= 0.0:
                continue
            k = min(max(((v.co - E).dot(ax) / L - 0.2) / 0.7, 0.0), 1.0)
            k = k * k * (3 - 2 * k)
            if k > 0.0:
                gt.add([v.index], w * k, 'REPLACE')
                gl_.add([v.index], w * (1 - k), 'REPLACE')


def smooth_weights(ob, groups, centres, radius, iters=6):
    """Blur the weights of `groups` among the vertices within `radius` of any of `centres` (their sum at each
    vertex is kept). Where the thigh meets the trunk the weights of the body change in a couple of edges, and
    the loose cloth of the suit broke into shards there when the leg was raised."""
    idx = {ob.vertex_groups[n].index: n for n in groups if n in ob.vertex_groups}
    me = ob.data
    near = [any((v.co - c).length < radius for c in centres) for v in me.vertices]
    nb = [[] for _ in me.vertices]
    for e in me.edges:
        a, b = e.vertices
        nb[a].append(b)
        nb[b].append(a)
    w = [{g: 0.0 for g in idx} for _ in me.vertices]
    for v in me.vertices:
        for e in v.groups:
            if e.group in idx:
                w[v.index][e.group] = e.weight
    total = [sum(d.values()) for d in w]
    for _ in range(iters):
        new = []
        for i, d in enumerate(w):
            if not near[i] or not nb[i]:
                new.append(d)
                continue
            new.append({g: 0.5 * d[g] + 0.5 * sum(w[j][g] for j in nb[i]) / len(nb[i]) for g in idx})
        w = new
    for i, d in enumerate(w):
        if not near[i]:
            continue
        ssum = sum(d.values())
        k = total[i] / ssum if ssum > 1e-9 else 0.0
        for g, name in idx.items():
            ob.vertex_groups[name].add([i], d[g] * k, 'REPLACE')


def skin_to(ob, arm):
    ob.parent = arm
    ob.matrix_parent_inverse = Matrix.Identity(4)
    for m in list(ob.modifiers):
        if m.type == 'ARMATURE':
            ob.modifiers.remove(m)
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    mod.use_vertex_groups = True
    return ob


# ---------------------------------------------------------------------------
# Parts: regions of the posed body (by skin weights) and cloth helpers
# ---------------------------------------------------------------------------
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')
TORSO = ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'neck_01', 'head')
LEGS = ('thigh_l', 'thigh_r', 'calf_l', 'calf_r')
WAIST = 0.15                      # belt line, along the spine from the H-point


def torso_axes():
    b = math.radians(BACK_REF)
    return V(-math.sin(b), 0, math.cos(b)), V(math.cos(b), 0, math.sin(b))     # up the spine, chest forward


def hand_bones(s):
    return ['hand_' + s] + ['%s_%02d_%s' % (f, k, s) for f in FINGERS for k in (1, 2, 3)]


def region_weight(ob, names):
    """Per vertex: summed weight of the groups `names`."""
    idx = {ob.vertex_groups[n].index for n in names if n in ob.vertex_groups}
    return [sum(e.weight for e in v.groups if e.group in idx) for v in ob.data.vertices]


def copy_part(src, name, keep, grow=0):
    """Copy of `src` with only the faces whose vertices all pass keep[i] (the region grown `grow` rings)."""
    ob = src.copy()
    ob.data = src.data.copy()
    ob.name = ob.data.name = name
    bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    sel = {i for i, k in enumerate(keep) if k}
    for _ in range(grow):
        add = set()
        for e in bm.edges:
            a, b = e.verts[0].index, e.verts[1].index
            if (a in sel) != (b in sel):
                add.update((a, b))
        sel |= add
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(v.index in sel for v in f.verts)], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.materials.clear()
    return ob


def relax(ob, passes=0, dist=0.0, lam=0.5, mu=-0.53):
    """Taubin smoothing (it does not shrink the limbs) and then every vertex pushed `dist` (a number or a
    list per vertex) along its normal."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    nb = []
    for v in bm.verts:
        es = [e for e in v.link_edges if e.is_boundary] if v.is_boundary else list(v.link_edges)
        nb.append([e.other_vert(v).index for e in es])
    co = [v.co.copy() for v in bm.verts]
    for _ in range(passes):
        for f in (lam, mu):
            new = []
            for i, n in enumerate(nb):
                if not n:
                    new.append(co[i])
                    continue
                c = Vector()
                for j in n:
                    c += co[j]
                new.append(co[i].lerp(c / len(n), f))
            co = new
    for v, c in zip(bm.verts, co):
        v.co = c
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * (dist[v.index] if isinstance(dist, list) else dist)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def bvh_of(ob, keep=None):
    me = ob.data
    polys = [tuple(p.vertices) for p in me.polygons if keep is None or all(keep[i] for i in p.vertices)]
    return BVHTree.FromPolygons([v.co.copy() for v in me.vertices], polys)


def trace(bvh, rays, lift=0.0, smooth=2):
    """Points where the rays (origin, direction) hit the surface, lifted, and their normals (against the
    ray: smoother than the faces'). Misses are dropped."""
    pts, nrm = [], []
    for o, d in rays:
        d = d.normalized()
        h = bvh.ray_cast(o, d, 2.0)
        if h[0] is not None:
            pts.append(h[0] - d * lift)
            nrm.append(-d)
    for _ in range(smooth):
        pts = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, len(pts) - 1)] + [pts[-1]]
    return pts, nrm


def strap(mb, pts, nrm, width, thick, mat, closed=False, sink=0.002):
    """Flat ribbon lying on a surface: `pts` on it, `nrm` its normals there."""
    n = len(pts)
    rings = []
    for i in range(n):
        a = pts[i - 1] if (closed or i > 0) else pts[i]
        b = pts[(i + 1) % n] if (closed or i < n - 1) else pts[i]
        t = (b - a).normalized()
        nn = (nrm[i] - t * nrm[i].dot(t)).normalized()
        s = t.cross(nn)
        w = (width[i] if isinstance(width, (list, tuple)) else width) * 0.5
        p = pts[i]
        rings.append([p - s * w - nn * sink, p + s * w - nn * sink, p + s * w + nn * thick, p - s * w + nn * thick])
    if closed:
        rings.append(rings[0])
    return mb.loft(rings, mat, closed=True, cap0=not closed, cap1=not closed)


def strap_fit(mb, bvh, pts, nrm, width, thick, mat, sink=0.002, cols=4, closed=False):
    """Ribbon that follows the surface across its width too (a flat one digs its edges into a chest or a
    shoulder, or lets them show through): each cross-section is traced onto the surface again."""
    n = len(pts)
    rings = []
    for i in range(n):
        a = pts[i - 1] if (closed or i > 0) else pts[i]
        b = pts[(i + 1) % n] if (closed or i < n - 1) else pts[i]
        t = (b - a).normalized()
        nn = (nrm[i] - t * nrm[i].dot(t)).normalized()
        s = t.cross(nn)
        w = width * 0.5
        lo, hi = [], []
        for j in range(cols + 1):
            q = pts[i] + s * w * (2.0 * j / cols - 1.0)
            h = bvh.ray_cast(q + nn * 0.04, -nn, 0.09)
            # (beyond the edge of the body, or into a fold: stay flat)
            surf = h[0] if h[0] is not None and abs((h[0] - q).dot(nn)) < 0.02 else q
            # never below the traced centre line: the middle of the ribbon stays taut over a hollow
            # ... nor climbing onto what sticks out beside it (the collar)
            k = min(max((surf - q).dot(nn), -0.004), 0.008)
            surf = q + nn * k
            lo.append(surf - nn * sink)
            hi.append(surf + nn * thick)
        rings.append(lo + hi[::-1])
    if closed:
        rings.append(rings[0])
    return mb.loft(rings, mat, closed=True, cap0=not closed, cap1=not closed)


def band(mb, loop, toward, lo, hi, thick, mat, taper=0.0, step=0.012, tuck=None, fit=None):
    """Band round an opening of a garment (cuff, hem, collar): `loop` its edge, `toward` a point beyond the
    opening; the band goes from `lo` to `hi` along the axis and closes in `taper`. A straight band over a sleeve
    or a trouser leg came through the cloth in slivers wherever the garment widens faster than the band, so its
    far end is either `tuck` m inside the garment (a knitted cuff coming out of the sleeve) or laid on the cloth
    (`fit`: the BVH of the garment), like a turn-up."""
    pts = B.resample_loop(loop, step)
    c = sum(pts, Vector()) / len(pts)
    ax = Vector()
    for i in range(len(pts)):
        ax += (pts[i] - c).cross(pts[(i + 1) % len(pts)] - c)
    ax.normalize()
    if ax.dot(toward - c) < 0:
        ax = -ax
    rings = []
    for p in pts:
        r = p - c
        r = (r - ax * r.dot(ax)).normalized()
        if fit is not None:
            on = []
            for k in (1.0, 0.67, 0.33):
                q = p + ax * (lo * k)
                on.append((fit.find_nearest(q)[0] or q) + r * thick)
            ring = [on[0] - r * (thick + 0.004)] + on + [p + r * thick]
        else:
            ring = [p + ax * lo - r * 0.004, p + ax * lo + r * (thick if tuck is None else -tuck)]
        rings.append(ring + [p + ax * hi + r * (thick - taper), p + ax * hi - r * (0.004 + taper)])
    rings.append(rings[0])
    mb.loft(rings, mat, closed=True)
    return c, ax, pts


def patch(mb, bvh, origin, d, right, up, w, h, thick, mat, cols=6, rows=5):
    """Rectangular patch sewn on a surface (pocket, flap): a grid of rays along `d`."""
    grid = []
    for j in range(rows + 1):
        for i in range(cols + 1):
            hit = bvh.ray_cast(origin + right * (w * (i / cols - 0.5)) + up * (h * (j / rows - 0.5)), d, 2.0)
            if hit[0] is None:
                return False
            grid.append(hit[0])
    nx = cols + 1
    top = [p - d * thick for p in grid]
    mb.faces(top, [[j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i]
                   for j in range(rows) for i in range(cols)], mat)
    rim = (list(range(nx)) + [j * nx + cols for j in range(1, rows + 1)]
           + [rows * nx + i for i in range(cols - 1, -1, -1)] + [j * nx for j in range(rows - 1, 0, -1)])
    m = len(rim)
    mb.faces([top[k] for k in rim] + [grid[k] + d * 0.002 for k in rim],
             [[a, (a + 1) % m, m + (a + 1) % m, m + a] for a in range(m)], mat)
    return True


def curve(xs, ys):
    """Smooth interpolation (Catmull-Rom) of ys over ascending xs."""
    def f(x):
        x = min(max(x, xs[0]), xs[-1])
        i = max(k for k in range(len(xs) - 1) if xs[k] <= x)
        t = (x - xs[i]) / (xs[i + 1] - xs[i])
        p0, p1, p2, p3 = ys[max(i - 1, 0)], ys[i], ys[i + 1], ys[min(i + 2, len(ys) - 1)]
        return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                      + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
    return f


def weigh_like(ob, src, arm):
    """Skin every vertex of `ob` like the nearest vertex of `src`."""
    kd = KDTree(len(src.data.vertices))
    for v in src.data.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    names = [g.name for g in src.vertex_groups]
    bones = {b.name for b in arm.data.bones}
    groups = {}
    for v in ob.data.vertices:
        _co, i, _d = kd.find(v.co)
        for e in src.data.vertices[i].groups:
            n = names[e.group]
            if n in bones and e.weight > 0.01:
                if n not in groups:
                    groups[n] = ob.vertex_groups.new(name=n)
                groups[n].add([v.index], e.weight, 'REPLACE')
    return skin_to(ob, arm)


def weigh_smooth(ob, src, arm, k=12, passes=12, pin=()):
    """Skin `ob` like the cloth under it, blended: the weights of its `k` nearest vertices of `src` (closer ones
    count more), then evened out along `ob`'s own edges. Skinned like the single nearest vertex, a strap over a
    fold (the lap belt in the crease between belly and thigh) took belly and thigh weights by turns and tore.
    `pin`: (point, radius, bone): within `radius` of `point` the vertices go over, gradually, to that bone
    alone (the end of a belt that is anchored to the seat, not to the leg beside it)."""
    kd = KDTree(len(src.data.vertices))
    for v in src.data.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    names = [g.name for g in src.vertex_groups]
    bones = {b.name for b in arm.data.bones}
    W = []
    for v in ob.data.vertices:
        acc, tot = {}, 0.0
        for _co, i, d in kd.find_n(v.co, k):
            w = 1.0 / (d + 0.005)
            tot += w
            for e in src.data.vertices[i].groups:
                n = names[e.group]
                if n in bones and e.weight > 0.01:
                    acc[n] = acc.get(n, 0.0) + w * e.weight
        W.append({n: a / tot for n, a in acc.items()})
    nb = [[] for _ in ob.data.vertices]
    for e in ob.data.edges:
        a, b = e.vertices
        nb[a].append(b)
        nb[b].append(a)
    for _ in range(passes):
        new = []
        for i, w in enumerate(W):
            acc = {n: x * 0.5 for n, x in w.items()}
            for j in nb[i]:
                for n, x in W[j].items():
                    acc[n] = acc.get(n, 0.0) + x * 0.5 / len(nb[i])
            new.append(acc if nb[i] else w)
        W = new
    for i, v in enumerate(ob.data.vertices):
        for c, r, bone in pin:
            f = max(0.0, min(1.0, 1.0 - (v.co - c).length / r))
            f = f * f * (3 - 2 * f)
            if f > 0:
                W[i] = {n: x * (1 - f) for n, x in W[i].items()}
                W[i][bone] = W[i].get(bone, 0.0) + f
    ob.vertex_groups.clear()
    groups = {}
    for i, w in enumerate(W):
        top = sorted(w.items(), key=lambda t: -t[1])[:4]
        tot = sum(x for _n, x in top) or 1.0
        for n, x in top:
            if x / tot < 0.01:
                continue
            if n not in groups:
                groups[n] = ob.vertex_groups.new(name=n)
            groups[n].add([i], x / tot, 'REPLACE')
    return skin_to(ob, arm)


def weigh_rigid(ob, bone, arm):
    ob.vertex_groups.clear()
    ob.vertex_groups.new(name=bone).add([v.index for v in ob.data.vertices], 1.0, 'REPLACE')
    return skin_to(ob, arm)


def clean_groups(ob, arm):
    bones = {b.name for b in arm.data.bones}
    for g in list(ob.vertex_groups):
        if g.name not in bones:
            ob.vertex_groups.remove(g)


def set_mats(ob, names, pick):
    """Materials `names` on `ob`; pick(polygon, centre) -> index."""
    ob.data.materials.clear()
    for n in names:
        ob.data.materials.append(MATS[n])
    for p in ob.data.polygons:
        p.material_index = pick(p, p.center)
        p.use_smooth = True


def join(name, objs, arm):
    objs = [o for o in objs if o is not None]
    for o in objs:
        for m in list(o.modifiers):
            o.modifiers.remove(m)
    ob = B.join_objects(name, objs) if len(objs) > 1 else objs[0]
    ob.name = ob.data.name = name
    return skin_to(ob, arm)


# ---------------------------------------------------------------------------
# Flight suit: the body without head, hands and feet, relaxed and let out, plus what is sewn on it
# ---------------------------------------------------------------------------
def build_suit(body, arm, info):
    bones = arm.data.bones
    u, fw = torso_axes()
    n = len(body.data.vertices)
    wh = region_weight(body, ['head', 'neck_01'])
    wha = region_weight(body, hand_bones('l') + hand_bones('r'))
    wf = region_weight(body, ['foot_l', 'ball_l', 'foot_r', 'ball_r'])
    suit = copy_part(body, 'suit', [wh[i] < 0.5 and wha[i] < 0.5 and wf[i] < 0.5 for i in range(n)])
    wl = region_weight(suit, LEGS)
    wt = region_weight(suit, ('pelvis', 'spine_01', 'spine_02', 'spine_03'))
    wc = region_weight(suit, ('calf_l', 'calf_r'))
    # cloth, not skin: let out more on trunk and legs, with the slight unevenness of a loose garment
    vs = suit.data.vertices
    relax(suit, passes=5, dist=[0.009 + 0.005 * wl[i] + 0.004 * wt[i] + 0.004 * wc[i]
                                + 0.003 * noise.noise(vs[i].co * 16.0) for i in range(len(wl))])
    # sleeves end square: the region copied from the body ends in a zigzag, and the cuff over it came out ragged
    info['sleeve'] = cut_sleeves(suit, arm)
    info['hem'] = cut_sleeves(suit, arm, legs=True)
    wl = region_weight(suit, LEGS)
    wtc = region_weight(suit, TORSO)

    def zone(p, c):
        lw = sum(wl[i] for i in p.vertices) / len(p.vertices)
        tw = sum(wtc[i] for i in p.vertices) / len(p.vertices)
        return 1 if (lw > 0.5 or (tw > 0.5 and c.dot(u) < WAIST)) else 0
    set_mats(suit, ['Crew_Suit', 'Crew_Suit2'], zone)
    torso = bvh_of(suit, [w > 0.5 for w in wtc])
    legs = bvh_of(suit, [w > 0.5 for w in wl])
    mb = MB('suit_trim')
    # --- openings: collar (with the undershirt showing in it), cuffs, hems
    ends = {'neck': bones['head'].head_local, 'hand_l': bones['middle_01_l'].head_local,
            'hand_r': bones['middle_01_r'].head_local, 'foot_l': bones['ball_l'].head_local,
            'foot_r': bones['ball_r'].head_local}
    neck_c = None
    for lp in B.boundary_loops(suit.data):
        pts = [co for co, _no in lp]
        c = sum(pts, Vector()) / len(pts)
        kind = min(ends, key=lambda k: (ends[k] - c).length)
        if kind == 'neck':
            c, ax, rp = band(mb, pts, ends[kind], -0.006, 0.032, 0.004, 'Crew_Trim', taper=0.007)
            m = len(rp)
            mb.faces([c - ax * 0.002] + [p - ax * 0.002 for p in rp], [[0, i + 1, (i + 1) % m + 1] for i in range(m)],
                     'Crew_Shirt')
            neck_c = c
        elif kind.startswith('hand'):
            band(mb, pts, ends[kind], -0.006, 0.012, 0.003, 'Crew_Trim', taper=0.005, tuck=0.002)
        else:
            c, ax, rp = band(mb, pts, ends[kind], -0.022, 0.006, 0.004, 'Crew_Trim', taper=0.002, fit=legs)
            # the trouser leg closed a little way in (a closed plug, so that its faces get their normals outwards):
            # the cloth has one side, and from below you looked up the leg and out through it
            m = len(rp)
            mb.faces([c - ax * 0.002, c - ax * 0.008] + [p - ax * 0.005 for p in rp],
                     [[0, i + 2, (i + 1) % m + 2] for i in range(m)] + [[1, (i + 1) % m + 2, i + 2] for i in range(m)],
                     'Crew_Trim')
    # --- zip down the front, waistband
    top = (neck_c.dot(u) if neck_c else 0.5) - 0.02
    pts, nrm = trace(torso, [(u * h + fw * 0.7, -fw) for h in [0.02 + 0.015 * k for k in range(int((top - 0.02) / 0.015) + 1)]],
                     lift=0.0005)
    if len(pts) > 3:
        strap(mb, pts, nrm, 0.011, 0.002, 'Crew_Zip')
        mb.box(pts[-1] + fw * 0.003 - u * 0.008, (0.004, 0.006, 0.016), 'Crew_Buckle', bevel=0.001, segs=1,
               rot=Matrix.Rotation(-math.radians(BACK_REF), 4, 'Y'))
    rays = []
    for k in range(44):
        a = math.tau * k / 44
        r = fw * math.cos(a) + Y * math.sin(a)
        rays.append((u * WAIST + fw * 0.02 + r * 0.7, -r))
    pts, nrm = trace(torso, rays, smooth=0)
    if len(pts) == 44:
        strap_fit(mb, torso, pts, nrm, 0.036, 0.0028, 'Crew_Belt', closed=True)
    # --- pockets: chest (with flap) and thigh (the ones you see from the seat)
    for sy in (1.0, -1.0):
        o = u * 0.335 + Y * sy * 0.126 + fw * 0.7             # clear of the shoulder straps
        patch(mb, torso, o, -fw, Y, u, 0.072, 0.095, 0.003, 'Crew_Suit')
        patch(mb, torso, o + u * 0.036, -fw, Y, u, 0.078, 0.034, 0.0055, 'Crew_Suit', rows=2)
    for s, sy in (('l', 1.0), ('r', -1.0)):
        hp, kn = bones['thigh_' + s].head_local, bones['calf_' + s].head_local
        a = (kn - hp).normalized()
        up = (Z - a * Z.dot(a)).normalized()
        side = a.cross(up)
        o = hp + a * ((kn - hp).length * 0.60) + up * 0.5 - side * sy * 0.012
        patch(mb, legs, o, -up, side, a, 0.115, 0.125, 0.0035, 'Crew_Suit2')
        patch(mb, legs, o - a * 0.048, -up, side, a, 0.121, 0.040, 0.0065, 'Crew_Suit2', rows=2)
    trim = mb.finish(sharp_angle=40)
    weigh_like(trim, suit, arm)
    return join('suit', [suit, trim], arm), dict(torso=torso, legs=legs)


# ---------------------------------------------------------------------------
# Hands (bare) and gloves
# ---------------------------------------------------------------------------
def cut_sleeves(suit, arm, legs=False):
    """Square end for each sleeve (or trouser leg), just behind the deepest notch of its ragged edge. Returns
    how far up the forearm from the wrist (up the shin from the ankle) each one ends (m)."""
    bones = arm.data.bones
    out = {}
    for s in 'lr':
        if legs:
            E, W = bones['calf_' + s].head_local.copy(), bones['foot_' + s].head_local.copy()
            groups = ['calf_' + s, 'foot_' + s, 'ball_' + s]
        else:
            E, W = bones['lowerarm_' + s].head_local.copy(), bones['hand_' + s].head_local.copy()
            groups = hand_bones(s) + ['lowerarm_' + s, 'lowerarm_twist_' + s]
        ax = (W - E).normalized()
        w = region_weight(suit, groups)
        bm = bmesh.new()
        bm.from_mesh(suit.data)
        vset = {v for v in bm.verts if w[v.index] > 0.5}
        edge = [v for v in vset if v.is_boundary and (v.co - W).length < (0.14 if legs else 0.09)]
        back = max([-(v.co - W).dot(ax) for v in edge] + [0.0]) + 0.003
        geom = list(vset) + [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset] +             [f for f in bm.faces if all(v in vset for v in f.verts)]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=W - ax * back, plane_no=ax, clear_outer=True)
        bm.to_mesh(suit.data)
        bm.free()
        out[s] = back
    suit.data.update()
    print('  %s end %.3f / %.3f m behind the joint' % ('trouser legs' if legs else 'sleeves', out['l'], out['r']))
    return out


def cut_wrists(ob, arm, back=0.03):
    """Square end for hands and gloves, `back` m up the forearm from the wrist (a number, or one per side): the
    region copied from the body ends in a zigzag of triangles, which showed as spikes over the cuff of the sleeve."""
    bones = arm.data.bones
    for s in 'lr':
        E, W = bones['lowerarm_' + s].head_local.copy(), bones['hand_' + s].head_local.copy()
        ax = (W - E).normalized()
        bk = back[s] if isinstance(back, dict) else back
        w = region_weight(ob, hand_bones(s) + ['lowerarm_' + s, 'lowerarm_twist_' + s])
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        vset = {v for v in bm.verts if w[v.index] > 0.5}
        geom = list(vset) + [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset] +             [f for f in bm.faces if all(v in vset for v in f.verts)]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=W - ax * bk, plane_no=ax, clear_inner=True)
        bm.to_mesh(ob.data)
        bm.free()
    ob.data.update()
    return ob


def build_hands(body, arm, info):
    wha = region_weight(body, hand_bones('l') + hand_bones('r'))
    keep = [w > 0.5 for w in wha]
    # (grown well past the wrist, then cut square 8 mm inside the sleeve: under its cuff band, which hides the
    # rim; further in, the rim of the glove showed through the cloth as a dark nick)
    back = {s: info['sleeve'][s] + 0.008 for s in 'lr'}
    hands = cut_wrists(copy_part(body, 'hands', keep, grow=9), arm, back)
    nails = group_weights(hands, ['fingernails'])
    set_mats(hands, ['Crew_Skin', 'Crew_Nail'], lambda p, c: 1 if all(i in nails for i in p.vertices) else 0)
    gloves = copy_part(body, 'gloves', keep, grow=9)
    relax(gloves, passes=1, dist=0.0017)
    cut_wrists(gloves, arm, back)
    wl = region_weight(gloves, hand_bones('l'))
    whand = region_weight(gloves, hand_bones('l') + hand_bones('r'))
    bones = arm.data.bones
    wrist = {s: (bones['hand_' + s].head_local.copy(), (bones['hand_' + s].head_local - bones['lowerarm_' + s].head_local).normalized())
             for s in 'lr'}

    def zone(p, c):
        if sum(whand[i] for i in p.vertices) / len(p.vertices) < 0.5:
            return 0
        s = 'l' if sum(wl[i] for i in p.vertices) / len(p.vertices) > 0.5 else 'r'
        # (the palm patch starts clear of the wrist: its ragged edge showed as teeth over the cuff)
        if (c - wrist[s][0]).dot(wrist[s][1]) < 0.022:
            return 0
        return 1 if p.normal.dot(info['hands'][s]['palm']) > 0.35 else 0
    set_mats(gloves, ['Crew_Glove', 'Crew_GlovePalm'], zone)
    return hands, gloves


# ---------------------------------------------------------------------------
# Boots: a last lofted along the sole of each foot, a shaft round the shin, sole and heel
# ---------------------------------------------------------------------------
def build_boots(body, arm, info):
    bones = arm.data.bones
    objs = []
    info['soles'] = {}
    for s, sy in (('l', 1.0), ('r', -1.0)):
        A, K = bones['foot_' + s].head_local.copy(), bones['calf_' + s].head_local.copy()
        f = info['hands'][s]['sole']
        l = (Y - f * Y.dot(f)).normalized()
        up = f.cross(l)
        wf = region_weight(body, ['foot_' + s, 'ball_' + s])
        pts = [body.data.vertices[i].co - A for i, w in enumerate(wf) if w > 0.6]
        fs, ls, us = [p.dot(f) for p in pts], [p.dot(l) for p in pts], [p.dot(up) for p in pts]
        f0, f1 = min(fs) - 0.008, max(fs) + 0.010
        lc, W = (min(ls) + max(ls)) / 2, (max(ls) - min(ls)) / 2 + 0.006
        u0 = min(us) - 0.004
        ah = -u0                                           # ankle joint above the insole
        Pt = lambda ff, ll, uu: A + f * ff + l * ll + up * uu
        hw = curve([0, .08, .25, .45, .65, .82, .94, 1], [0.50, .72, .80, .90, 1.0, .93, .68, .34])
        ht = curve([0, .30, .45, .60, .75, .88, .96, 1], [ah + .03, ah + .03, .080, .066, .056, .048, .039, .026])
        mb = MB('boot_foot_' + s)
        rings = [[Pt(f0 + 0.002, lc, u0 + ht(0) * 0.45)]]
        for i in range(16):
            t = 0.03 + 0.94 * i / 15
            w, h = W * hw(t), ht(t)
            uc, ru, rl = u0 + h * 0.40, h * 0.60, h * 0.40
            ring = []
            for k in range(20):
                a = math.tau * k / 20
                c, sn = math.cos(a), math.sin(a)
                ring.append(Pt(lerp(f0, f1, t), lc + w * B.sgnpow(c, 2 / 2.5),
                               uc + (ru * B.sgnpow(sn, 2 / 2.2) if sn >= 0 else rl * B.sgnpow(sn, 2 / 3.6))))
            rings.append(ring)
        rings.append([Pt(f1 - 0.002, lc, u0 + ht(1) * 0.45)])
        mb.loft(rings, 'Crew_Boot', closed=True)
        srings = []
        for t in (0.0, 0.03, 0.10, 0.20, 0.27, 0.30, 0.45, 0.60, 0.75, 0.88, 0.96, 1.0):
            w = W * hw(t) * (1.0 if 0.02 < t < 0.98 else 0.8) + 0.004
            bot = u0 - 0.012 - (0.010 if t < 0.285 else 0.0)
            x = lerp(f0 - 0.003, f1 + 0.003, t)
            srings.append([Pt(x, lc - w, u0 + 0.006), Pt(x, lc + w, u0 + 0.006), Pt(x, lc + w, bot), Pt(x, lc - w, bot)])
        mb.loft(srings, 'Crew_Sole', closed=True, cap0=True, cap1=True)
        objs.append(weigh_rigid(mb.finish(sharp_angle=50), 'foot_' + s, arm))
        # shaft round the shin
        ax = (K - A).normalized()
        e1 = (f - ax * f.dot(ax)).normalized()
        e2 = ax.cross(e1)
        wc = region_weight(body, ['calf_' + s, 'foot_' + s])
        cv = [body.data.vertices[i].co for i, w in enumerate(wc) if w > 0.6]
        mb = MB('boot_shaft_' + s)
        rings, c, r = [], A.copy(), 0.045
        # (as wide as a boot up to the trouser leg and slimmer than the shin inside it, with no rim: the body is
        # not exported, and a round shaft as wide as the boot came through the cloth in blotches)
        hem = info['hem'][s]
        for h in [-0.015, 0.0, 0.02] + ([hem - 0.012] if hem > 0.04 else []) + [hem + 0.006, hem + 0.03, hem + 0.055]:
            near = [p for p in cv if abs((p - A).dot(ax) - max(h, 0.02)) < 0.012]
            if near:
                m = sum(near, Vector()) / len(near)
                c = A + ax * h + (m - A - ax * (m - A).dot(ax))
                rad = [(p - c - ax * (p - c).dot(ax)).length for p in near]
                r = max(0.5 * (sum(rad) / len(rad) + max(rad)) + 0.006, 0.043) if h < hem else min(rad) + 0.007
            else:
                c = c + ax * 0.02
            rings.append([c + (e1 * math.cos(math.tau * k / 20) + e2 * math.sin(math.tau * k / 20)) * r for k in range(20)])
        mb.loft(rings, 'Crew_Boot', closed=True)
        objs.append(weigh_rigid(mb.finish(sharp_angle=50), 'calf_' + s, arm))
        info['soles'][s] = dict(ball=Pt(lerp(f0, f1, 0.70), lc, u0 - 0.012), heel=Pt(lerp(f0, f1, 0.12), lc, u0 - 0.022),
                                dir=f.copy(), up=up.copy())
    return join('boots', objs, arm)


# ---------------------------------------------------------------------------
# Harness: lap belt, two shoulder straps and the buckle, lying on the suit
# ---------------------------------------------------------------------------
def build_harness(suit, arm):
    u, fw = torso_axes()
    keep = [w > 0.5 for w in region_weight(suit, TORSO + LEGS)]
    bvh = bvh_of(suit, keep)
    # lap belt: two taut halves, each from its anchor on the seat beside the hip, over the top of the thigh
    # in the crease, to the buckle low on the belly; straight where nothing holds it up, lying on the body where
    # it presses on it. (It used to be traced along the crease and run down the side of the hip: it came out
    # creased and twisted, and fixed to the pelvis it floated off in an arc as soon as the legs left the bind
    # pose.) Skinned like the cloth under it, blended, so it goes with the legs without tearing.
    lap = MB('lap')
    d = (-u - fw * 0.55).normalized()
    T = u * 0.065 + fw * 0.11
    h = bvh.ray_cast(T - d * 0.7, d, 2.0)
    buckle = (h[0] if h[0] is not None else T) - d * 0.006
    bn = -d
    bones = arm.data.bones
    inner = (bones['thigh_l'].head_local + bones['thigh_r'].head_local) * 0.5 + u * 0.08

    def outward(q, n):
        n = n.normalized()
        return n if n.dot(q - inner) >= 0 else -n

    def taut(a, b, n=16, lift=0.006):
        pts = [a.lerp(b, k / n) for k in range(n + 1)]
        for _ in range(40):
            for k in range(1, n):
                p = (pts[k - 1] + pts[k + 1]) * 0.5
                q, nn, _i, _d = bvh.find_nearest(p)
                if q is not None:
                    nn = outward(q, nn)
                    if (p - q).dot(nn) < lift:
                        p = q + nn * lift
                pts[k] = p
        nrm = []
        for p in pts:
            q, nn, _i, _d = bvh.find_nearest(p)
            nrm.append(outward(q, nn) if q is not None else bn)
        # (the ribbon does not twist along a straight strap: normals smoothed)
        for _ in range(4):
            nrm = [nrm[0]] + [(nrm[k - 1] + nrm[k] * 2 + nrm[k + 1]).normalized() for k in range(1, n)] + [nrm[-1]]
        return pts, nrm
    anchors = []
    for sy in (1.0, -1.0):
        hip = bones['thigh_l' if sy > 0 else 'thigh_r'].head_local
        anchor = hip + Y * sy * 0.11 - u * 0.05 - fw * 0.04
        anchors.append(anchor)
        pts, nrm = taut(anchor, buckle + Y * sy * 0.02)
        strap(lap, pts, nrm, [0.04] + [0.046] * (len(pts) - 1), 0.003, 'Crew_Harness')
    lap.cyl(buckle + bn * 0.002, buckle + bn * 0.013, 0.031, 'Crew_Buckle', n=24)
    lap.cyl(buckle + bn * 0.013, buckle + bn * 0.016, 0.013, 'Crew_Harness', n=16)
    # (the end at the seat goes with the pelvis, the seat: with the cloth under it, the thigh's, it swung up the
    # side of the leg as soon as the knee rose)
    lap = weigh_smooth(lap.finish(sharp_angle=40), suit, arm, pin=[(a, 0.14, 'pelvis') for a in anchors])
    # shoulder straps: from the buckle up the chest, over the shoulder and down the back
    mb = MB('straps')
    for sy in (1.0, -1.0):
        rays = []
        for k in range(15):
            h = 0.12 + 0.02 * k
            rays.append((u * h + Y * sy * lerp(0.018, 0.070, k / 14) + fw * 0.7, -fw))
        # (up the chest inside the pockets, then out over the shoulder clear of the collar: it is 44 mm wide)
        for k in range(1, 17):
            a = math.radians(10 * k)
            dv = fw * math.cos(a) + u * math.sin(a)
            t = min(1.0, k / 5.0)
            Cs = u * 0.40 + fw * 0.02 + Y * sy * lerp(0.070, 0.092, t * t * (3 - 2 * t))
            rays.append((Cs + dv * 0.7, -dv))
        pts, nrm = trace(bvh, rays, lift=0.003)
        pts = [buckle] + pts
        nrm = [bn] + nrm
        strap_fit(mb, bvh, pts, nrm, 0.044, 0.003, 'Crew_Harness')
    return join('harness', [lap, weigh_like(mb.finish(sharp_angle=40), suit, arm)], arm)


# ---------------------------------------------------------------------------
# Head: skin with lips and hairline, eyebrows, eyes and hair
# ---------------------------------------------------------------------------
def hair_volume(hair, thick, edge=0.0015, ramp=0.04):
    """Per vertex: how far the hair stands off the scalp. From `edge` on the hairline to `thick` at `ramp` m
    from it (measured along the mesh), with low-frequency lumps."""
    from mathutils import noise
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    bm.verts.ensure_lookup_table()
    dist = {v.index: 0.0 for v in bm.verts if v.is_boundary}
    todo = sorted(dist)
    while todo:
        nxt = []
        for i in todo:
            v = bm.verts[i]
            for e in v.link_edges:
                o = e.other_vert(v)
                d = dist[i] + e.calc_length()
                if d < dist.get(o.index, 1e9) - 1e-9:
                    dist[o.index] = d
                    nxt.append(o.index)
        todo = nxt
    out = []
    for v in bm.verts:
        k = min(dist.get(v.index, ramp) / ramp, 1.0)
        k = k * k * (3 - 2 * k)
        out.append((edge + (thick - edge) * k) * (1 + 0.22 * k * noise.noise(v.co * 34)))
    bm.free()
    return out


def hair_bob(hair, F):
    """Hair down to the jaw at the sides and the back (a bob): a curtain hung from the hairline behind the
    temples, flaring a little and turning in at the bottom."""
    C, eye = F['C'], F['eye']
    loop = max(B.boundary_loops(hair.data), key=len)
    pts = [co.copy() for co, _no in loop]
    back = [p.x < eye.x - 0.045 for p in pts]
    if all(back) or not any(back):
        return None
    k0 = next(i for i in range(len(pts)) if back[i] and not back[i - 1])       # the arc starts at one temple
    arc = []
    for j in range(len(pts)):
        if not back[(k0 + j) % len(pts)]:
            break
        arc.append(pts[(k0 + j) % len(pts)])
    mb = MB('bob')
    n = len(arc)
    rings = []
    for i, p in enumerate(arc):
        o = V(p.x - C.x, p.y, 0).normalized()
        ends = min(i, n - 1 - i) / 4.0                                # it begins gradually at the temples
        e = min(ends, 1.0)
        bottom = eye.z - 0.105 - 0.012 * max(0.0, -o.x)               # jaw level; a little longer at the back
        L = max(0.0, p.z - bottom) * (0.25 + 0.75 * e)
        outer, inner = [], []
        for r in range(6):
            t = r / 5
            q = p + o * (0.003 + (0.016 * e) * math.sin(math.pi * min(t * 0.86, 1.0))) - Z * (L * t)
            outer.append(q)
            inner.append(q - o * (0.008 if r else 0.004))
        rings.append(outer + inner[::-1])
    mb.loft(rings, 'Crew_Hair', closed=True, cap0=True, cap1=True)
    return mb.finish(sharp_angle=50)


def build_head(body, arm, info, spec):
    wh = region_weight(body, ['head', 'neck_01'])
    head = copy_part(body, 'head', [w >= 0.5 for w in wh], grow=3)
    lips, scalp = group_weights(head, ['lips']), group_weights(head, ['scalp'])
    crown = max(v.co.z for v in head.data.vertices)
    style = spec.get('hair_style', 'short')
    haired = lambda c: style != 'bald' or c.z < crown - 0.055

    def zone(p, c):
        if all(i in lips for i in p.vertices):
            return 1
        return 2 if (all(i in scalp for i in p.vertices) and haired(c)) else 0
    set_mats(head, ['Crew_Skin', 'Crew_Lips', 'Crew_Hair'], zone)
    bvh = bvh_of(head)
    eye = info['eye']
    # landmarks of this head, for everything worn on it
    hv = [v.co for v, w in zip(head.data.vertices, region_weight(head, ['head'])) if w > 0.95]
    x_back = min(p.x for p in hv)
    x_front = bvh.ray_cast(V(eye.x + 0.4, 0, eye.z + 0.05), -X, 1.0)[0].x
    hw = max(abs(p.y) for p in hv if p.z > eye.z + 0.035)
    ev = [head.data.vertices[i].co for i in group_weights(head, ['ears'])]
    ear = V(sum(p.x for p in ev) / len(ev), max(abs(p.y) for p in ev), sum(p.z for p in ev) / len(ev))
    lv = [head.data.vertices[i].co for i in lips]
    mouth = V(max(p.x for p in lv), 0, sum(p.z for p in lv) / len(lv))
    thick = spec.get('hair_thick', 0.005)
    F = dict(bvh=bvh, eye=eye, eyes=info['eyes'], crown=crown, x_back=x_back, x_front=x_front, hw=hw, ear=ear,
             mouth=mouth, hair=min(thick, 0.006), C=V((x_front + x_back) / 2 + 0.005, 0, crown - 0.112),
             kx=min(max((x_front - x_back) / 0.194, 0.94), 1.10), ky=min(max(2 * hw / 0.152, 0.94), 1.10))
    print('  head: length %.3f breadth %.3f crown %.3f ear %s mouth %s -> kx %.2f ky %.2f' % (
        x_front - x_back, 2 * hw, crown - eye.z, tuple(round(c, 3) for c in ear), tuple(round(c, 3) for c in mouth),
        F['kx'], F['ky']))
    # eyebrows
    mb = MB('brows')
    for sy in (1.0, -1.0):
        rays = [(V(eye.x + 0.4, sy * lerp(0.011, 0.053, k / 7), eye.z + 0.019 + 0.006 * math.sin(math.pi * (k / 7) ** 0.8)), -X)
                for k in range(8)]
        pts, nrm = trace(bvh, rays, lift=0.0004, smooth=1)
        if len(pts) == 8:
            strap(mb, pts, nrm, [0.0065, 0.0075, 0.0075, 0.007, 0.0065, 0.0055, 0.0045, 0.003], 0.0011, 'Crew_Hair', sink=0.0005)
    head = join('head', [head, weigh_rigid(mb.finish(sharp_angle=60), 'head', arm)], arm)
    # eyes
    mb = MB('eyes')
    for s in ('l', 'r'):
        c, r = info['eyes'][s]
        fs = mb.sphere(c, r * 0.97, 'Crew_EyeWhite', seg=24, rings=16, rot=Quaternion(Y, math.radians(90)))
        ii, pi_ = mb.mi('Crew_Iris'), mb.mi('Crew_Pupil')
        for fc in fs:
            a = math.degrees((fc.calc_center_median() - c).angle(X))
            if a < 12.5:
                fc.material_index = pi_
            elif a < 27:
                fc.material_index = ii
    eyes = weigh_rigid(mb.finish(sharp_angle=80), 'head', arm)
    # hair: the scalp let out; a ponytail for long hair
    keep = [False] * len(head.data.vertices)
    sc = group_weights(head, ['scalp'])
    for i in sc:
        keep[i] = haired(head.data.vertices[i].co)
    # a head of hair, not a swimming cap: thin along the hairline and fuller toward the crown, with some
    # unevenness; `thick` is how much it stands off the skin where it is fullest. Twice: loose (`hair`) and
    # pressed down by a cap or a sun hat (`hair_flat`), which are made for hair F['hair'] thick.
    def make_hair(name, full):
        ob = copy_part(head, name, keep)
        relax(ob, passes=2, dist=hair_volume(ob, full))
        set_mats(ob, ['Crew_Hair'], lambda p, c: 0)
        parts = [ob]
        if style == 'bob':
            parts.append(hair_bob(ob, F))
        if spec.get('ponytail'):
            mb = MB('ponytail')
            base = V(x_back + 0.012, 0, eye.z + 0.035)
            path = B.catmull([base, base + V(-0.035, 0, 0.004), base + V(-0.062, 0, -0.035), base + V(-0.070, 0, -0.095),
                              base + V(-0.064, 0, -0.150)], 5)
            mb.tube(path, [lerp(0.021, 0.008, (k / (len(path) - 1)) ** 1.6) for k in range(len(path))], 'Crew_Hair', n=12)
            mb.tube([base + V(-0.030, 0, 0.003), base + V(-0.040, 0, 0.001)], 0.0225, 'Crew_Trim', n=12)
            parts.append(mb.finish(sharp_angle=60))
        return weigh_rigid(join(name, parts, arm), 'head', arm)
    hair = make_hair('hair', thick)
    hair_flat = make_hair('hair_flat', F['hair'])
    return head, eyes, hair, hair_flat, F


# ---------------------------------------------------------------------------
# Headgear, rigid on the head bone and made to the measures of each head (F). Shapes after photographs of
# the real things: the open-face helmet with a long visor of gyro and microlight pilots, a David Clark
# headset, a six-panel cap, the cotton bucket hat of glider pilots, aviator and plastic-frame sunglasses,
# a 1930s leather helmet with goggles, a full-face helmet.
# ---------------------------------------------------------------------------
def smooth01(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3.0 - 2.0 * t)


def fold(a):
    """Azimuth in degrees -> -180..180."""
    return (a + 180.0) % 360.0 - 180.0


class Egg:
    """Surface round a head: a superellipsoid cap above `ze` (the height of greatest girth) and, below it,
    walls that close in by `tuck` (a fraction of the radius, or tuck(|a|)) `depth` m further down. Azimuth
    in degrees: 0 = front, 90 = the left ear. `extra(|a|, z)` lets it out locally (m); `push(|a|, z)` moves
    it forward (m), which is how a chin bar juts out without getting any wider."""
    def __init__(self, cx, rf, rb, ry, top, ze, p=2.3, q=2.2, tuck=0.0, depth=0.12, extra=None, push=None):
        self.cx, self.rf, self.rb, self.ry, self.top, self.ze = cx, rf, rb, ry, top, ze
        self.p, self.q, self.tuck, self.depth, self.extra, self.push = p, q, tuck, depth, extra, push

    def s(self, z, a=0.0):
        if z >= self.ze:
            u = min(1.0, (z - self.ze) / (self.top - self.ze))
            return max(0.0, 1.0 - u ** self.p) ** (1.0 / self.p)
        d = (self.ze - z) / self.depth
        return 1.0 - (self.tuck(abs(fold(a))) if callable(self.tuck) else self.tuck) * d * d

    def pt(self, a, z, out=0.0):
        s = self.s(z, a)
        c, sn = math.cos(math.radians(a)), math.sin(math.radians(a))
        if self.extra:
            out += self.extra(abs(fold(a)), z)
        rx = self.rf if c >= 0 else self.rb
        fwd = self.push(abs(fold(a)), z) if self.push else 0.0
        return V(self.cx + (rx * s + out) * B.sgnpow(c, 2 / self.q) + fwd, (self.ry * s + out) * B.sgnpow(sn, 2 / self.q), z)


def fitted(egg, F, pad):
    """egg.pt, but nowhere closer than `pad` to the head (ears, cheekbones, the back of the skull)."""
    bvh, crown = F['bvh'], F['crown']

    def pt(a, z, out=0.0):
        p = egg.pt(a, z, out)
        o = V(egg.cx, 0.0, min(z, crown - 0.065))
        d = p - o
        L = d.length
        if L < 1e-6:
            return p
        d /= L
        h = bvh.ray_cast(o + d * 0.5, -d, 0.5)[0]
        if h is not None and (h - o).length + pad + out > L:
            p = o + d * ((h - o).length + pad + out)
        return p
    return pt


def normal_at(fn, a, z, top=None):
    """Outward normal of the surface fn(a, z) (numeric)."""
    if top is not None and z > top - 0.002:
        return Z.copy()
    p0 = fn(a, z)
    n = (fn(a, z - 0.003) - p0).cross(fn(a + 3.0, z) - p0)
    return n.normalized() if n.length > 1e-12 else Z.copy()


def resharp(ob, angle=50.0):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    B.mark_sharp(bm, angle)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def shell(name, n, rows, pt, keep, mat, thick, liner, levels=1):
    """Shell on a polar grid: `rows` are the parameters of its rings from the crown down (the first one is the
    apex) and it has `n` columns round the head; pt(a, v) gives each point. The faces whose centre (|a|, v)
    fails `keep` are left out, which is how openings are cut: their edges are grid lines, so they come out
    clean, and the subdivision rounds the corners. Solidified `thick` inwards (`liner` inside and on the
    rim) and subdivided `levels` times. mat: a name or mat(|a|, v)."""
    mb = MB(name)
    az = [360.0 * k / n for k in range(n)]
    P = [[pt(0.0, rows[0])]] + [[pt(fold(a), v) for a in az] for v in rows[1:]]
    for j in range(len(rows) - 1):
        vm = (rows[j] + rows[j + 1]) / 2
        for k in range(n):
            k2 = (k + 1) % n
            am = abs(fold(az[k] + 180.0 / n))
            if not keep(am, vm):
                continue
            quad = [P[0][0], P[1][k], P[1][k2]] if j == 0 else [P[j][k], P[j + 1][k], P[j + 1][k2], P[j][k2]]
            mb.faces(quad, [list(range(len(quad)))], mat(am, vm) if callable(mat) else mat)
    mb.mi(liner)                                   # last slot: the solidify offsets clamp to it
    ob = mb.finish(sharp_angle=180, recalc=False)
    sol = ob.modifiers.new('thick', 'SOLIDIFY')
    sol.thickness, sol.offset, sol.use_even_offset, sol.use_rim = thick, -1.0, True, True
    sol.material_offset = sol.material_offset_rim = 100
    if levels:
        sub = ob.modifiers.new('sub', 'SUBSURF')
        sub.levels = sub.render_levels = levels
    B.apply_mods(ob)
    return resharp(ob)


def sheet(mb, cols, rws, fn, mat):
    """Open grid fn(u, v), u and v in 0..1."""
    grid = [fn(i / cols, j / rws) for j in range(rws + 1) for i in range(cols + 1)]
    nx = cols + 1
    return mb.faces(grid, [[j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i]
                           for j in range(rws) for i in range(cols)], mat)


def meridian(fn, a, z0, z1, top, n=10):
    """Points and normals up (or down) the surface at azimuth a, closer together toward the crown."""
    pts, nrm = [], []
    for k in range(n):
        t = k / (n - 1)
        t = 1 - (1 - t) ** 1.7 if z1 > z0 else t ** 1.7
        z = lerp(z0, z1, t)
        pts.append(fn(a, z))
        nrm.append(normal_at(fn, a, z, top))
    return pts, nrm


def onto(ob):
    """snap(p) -> (point, normal) on the outside of a built shell: what is drawn on a shell follows the
    mesh it ended up with (the subdivision pulls it in from the surface it was computed on)."""
    bvh = bvh_of(ob)
    c = sum((v.co for v in ob.data.vertices), Vector()) / len(ob.data.vertices)

    def snap(p):
        d = (p - c).normalized()
        h = bvh.ray_cast(p + d * 0.05, -d, 0.3)
        return (h[0], d) if h[0] is not None else (p, d)
    snap.bvh = bvh
    return snap


def stripe(mb, snap, fn, top, z_front, z_back, width, mat, n=34):
    """Painted band over the crown, from the brow to the nape."""
    pf, _ = meridian(fn, 0.0, z_front, top - 0.0025, top, n)
    pb, _ = meridian(fn, 180.0, top - 0.0025, z_back, top, n)
    hits = [snap(p) for p in pf + [fn(0.0, top)] + pb]
    return strap_fit(mb, snap.bvh, [h[0] for h in hits], [h[1] for h in hits], width, 0.0008, mat, sink=0.0008, cols=6)


def chin_strap(mb, F, anchor, width, mat, lift=0.0016, buckle=None):
    """Strap from one side of the jaw to the other under the chin, lying on the skin: rays in the plane
    through `anchor` (a point inside the head, between the two ends) and the underside of the chin."""
    bvh, mouth = F['bvh'], F['mouth']
    h = bvh.ray_cast(V(mouth.x - 0.024, 0.0, mouth.z - 0.25), Z, 0.4)[0]
    chin = h if h is not None else mouth + V(-0.024, 0.0, -0.045)
    d2 = (chin - anchor).normalized()
    rays = []
    for k in range(17):
        phi = math.radians(lerp(-80.0, 80.0, k / 16))
        d = d2 * math.cos(phi) + Y * math.sin(phi)
        rays.append((anchor + d * 0.35, -d))
    pts, nrm = trace(bvh, rays, lift=lift, smooth=1)
    if len(pts) < 12:
        return None
    strap(mb, pts, nrm, width, 0.0018, mat, sink=0.001)
    if buckle:
        i = len(pts) - 5
        mb.lathe([(0.0, 0.0032), (0.0075, 0.0032), (0.0085, 0.0015), (0.0085, 0.0)], pts[i], nrm[i], buckle, n=4)
    return pts


def head_frame(F):
    """Centre line of the skull (x) and its half length, front to back."""
    return (F['x_front'] + F['x_back']) / 2, (F['x_front'] - F['x_back']) / 2


def boom_mic(mb, start, F, side=0.014):
    """Boom microphone with its foam muff, from `start` (at the left cheek) to the corner of the mouth."""
    mouth = F['mouth']
    tip = mouth + V(0.019, side, -0.004)
    mid = V(lerp(start.x, tip.x, 0.60), lerp(start.y, tip.y, 0.40) + 0.010, lerp(start.z, tip.z, 0.75))
    path = B.catmull([start, mid, tip], 6)
    mb.tube(path, 0.0026, 'Crew_Plastic', n=6)
    mb.sphere(tip, 0.0115, 'Crew_Foam', seg=14, rings=10, scale=(0.92, 1.35, 0.92))


def visor(mb, mv, egg, cx, prof, Av, z_top, z_bot, z_side, mat, gap=0.0045, sag=0.008, e=2.6, band=0.0):
    """Bubble visor hinged at the temples, over the surface `egg`: `gap` clear of it at the sides and, in
    front, out to the profile prof(z) -> x of its centre line. From z_top down to z_bot in the middle and
    to z_side at the hinges (+-Av degrees). band: width of a dark strip along its top. Returns vis(u, v)."""
    def vis(u, v):
        u = 2.0 * u - 1.0
        a = Av * u
        z = lerp(z_top - sag * u * u, lerp(z_bot, z_side, abs(u) ** e), v)
        w = max(0.0, math.cos(math.radians(a * 90.0 / (Av + 8.0)))) ** 1.3
        return egg.pt(a, z, out=gap + max(0.0, prof(z) - egg.pt(0.0, z).x - gap) * w)
    sheet(mv, 28, 10, vis, mat)
    edge = ([vis(0.0, j / 10) for j in range(11)] + [vis(i / 28, 1.0) for i in range(1, 29)]
            + [vis(1.0, 1 - j / 10) for j in range(1, 11)] + [vis(1 - i / 28, 0.0) for i in range(1, 28)])
    B.closed_tube(mb, edge, 0.0011, 'Crew_Plastic', n=5)
    if band:
        bp, bn = [], []
        for i in range(29):
            u = i / 28
            v = 0.63 * band / max(0.03, (vis(u, 0.0) - vis(u, 1.0)).length)
            q = vis(u, v)
            n_ = (vis(min(u + 0.01, 1.0), v) - vis(max(u - 0.01, 0.0), v)).cross(vis(u, v + 0.02) - vis(u, max(v - 0.02, 0.0)))
            n_.normalize()
            bp.append(q)
            bn.append(n_ if n_.dot(q - V(cx, 0.0, q.z)) > 0 else -n_)
        strap(mb, bp, bn, band, 0.0011, 'Crew_Plastic', sink=0.0002)
    return vis


def gear_helmet(F, arm):
    """Open-face ("jet") helmet of a gyro or microlight pilot: a round shell down over the ears, closing in
    under the back of the skull; the long bubble visor hinged at the temples (down: these are open
    cockpits), boom microphone and chin strap."""
    eye, ear, mouth = F['eye'], F['ear'], F['mouth']
    cx, hl = head_frame(F)
    ry = max(F['hw'] + 0.028, ear.y + 0.017)
    top, ze = F['crown'] + 0.030, eye.z + 0.030
    z_brow, z_bot = eye.z + 0.046, ear.z - 0.062
    tuck = lambda a: lerp(0.15, 0.31, smooth01((a - 85.0) / 70.0))
    egg = Egg(cx, hl + 0.026, hl + 0.030, ry, top, ze, p=2.05, q=2.1, tuck=tuck, depth=ze - z_bot)
    n, A0 = 32, 67.5
    rows = ([top] + [lerp(ze, top, u) for u in (0.95, 0.84, 0.69, 0.52, 0.34)]
            + [z_brow, eye.z + 0.016, eye.z - 0.014, eye.z - 0.044, lerp(eye.z - 0.044, z_bot, 0.55), z_bot])

    def pt(a, z):
        if z < z_brow - 1e-6:
            t = (z_brow - z) / (z_brow - z_bot)
            A = lerp(66.0, 52.0, smooth01(t))          # the cheek pieces come forward toward the jaw
            aa = abs(a)
            aa = aa * A / A0 if aa <= A0 else A + (aa - A0) * (180.0 - A) / (180.0 - A0)
            a = math.copysign(aa, a)
            z -= 0.012 * smooth01((aa - 100.0) / 60.0) * t * t      # a little deeper at the nape
        return egg.pt(a, z)
    sh = shell('helmet_shell', n, rows, pt, lambda a, z: not (a < A0 and z < z_brow), 'Crew_Helmet', 0.015,
               'Crew_Plastic')
    snap = onto(sh)
    mb = MB('helmet_bits')
    stripe(mb, snap, egg.pt, top, z_brow + 0.005, z_bot + 0.010, 0.026, 'Crew_Stripe')
    # visor: it stands clear of the nose and of the microphone, which is why it bulges below the eyes
    z_piv = eye.z + 0.032
    Av, z_vt, z_vb = 78.0, z_brow + 0.020, mouth.z - 0.050
    xf, gap = F['x_front'], 0.0045
    prof = curve([z_vb, mouth.z, eye.z - 0.040, eye.z + 0.004, z_vt],
                 [xf + 0.027, xf + 0.047, xf + 0.054, xf + 0.047, egg.pt(0.0, z_vt).x + gap])

    mv = MB('helmet_visor')
    # (the dark strip along its top, from hinge to hinge, is where it is screwed on)
    visor(mb, mv, egg, cx, prof, Av, z_vt, z_vb, z_piv - 0.017, 'Crew_Shield', gap=gap, band=0.015)
    for sy in (1.0, -1.0):
        c0 = egg.pt(sy * (Av + 3.0), z_piv, out=gap)
        d = normal_at(egg.pt, sy * (Av + 3.0), z_piv)
        mb.lathe([(0.0, 0.0050), (0.0115, 0.0050), (0.0150, 0.0020), (0.0150, -0.006)], c0, d, 'Crew_Plastic', n=22)
        mb.lathe([(0.0, 0.0072), (0.0040, 0.0068), (0.0052, 0.0048)], c0, d, 'Crew_Frame', n=12)
    boom_mic(mb, egg.pt(58.0, mouth.z + 0.030, out=-0.010), F)
    chin_strap(mb, F, V(cx + 0.015, 0.0, z_bot + 0.012), 0.017, 'Crew_Plastic')
    return weigh_rigid(join('gear_helmet', [sh, mb.finish(sharp_angle=50), mv.finish(sharp_angle=180)], arm), 'head', arm)


def rim_loops(ob, mat_a, mat_b):
    """Closed loops of the edges where faces of two materials meet: with the shell in one and its liner in
    the other, the outer edge of each opening as the subdivision left it."""
    names = [m.name for m in ob.data.materials]
    pair = {names.index(mat_a), names.index(mat_b)}
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    adj, co = {}, {}
    for e in bm.edges:
        if len(e.link_faces) == 2 and {f.material_index for f in e.link_faces} == pair:
            i, j = e.verts[0].index, e.verts[1].index
            adj.setdefault(i, []).append(j)
            adj.setdefault(j, []).append(i)
            co[i], co[j] = e.verts[0].co.copy(), e.verts[1].co.copy()
    bm.free()
    loops, seen = [], set()
    for start in adj:
        if start in seen:
            continue
        loop, prev, cur = [start], None, start
        seen.add(start)
        while True:
            nx = [v for v in adj[cur] if v != prev and v not in seen]
            if not nx:
                break
            prev, cur = cur, nx[0]
            seen.add(cur)
            loop.append(cur)
        if len(loop) > 8:
            loops.append([co[i] for i in loop])
    return loops


def gear_full(F, arm):
    """Full-face helmet of the invented, futuristic machines, after the carbon ones of paraglider and
    microlight pilots. Close to the face: it narrows from the ears down to the jaw, and the chin bar juts
    forward without getting wider. A rubber bead round the opening and a clear visor hinged at the temples;
    a crease round the back, with the dome running out to a tail above it and the ear pods below; vents and
    the adjusting wheel at the nape."""
    eye, ear, mouth = F['eye'], F['ear'], F['mouth']
    cx, hl = head_frame(F)
    ry = max(F['hw'] + 0.026, ear.y + 0.015)
    top, ze = F['crown'] + 0.026, eye.z + 0.030
    z_hi, z_lo, z_bot = eye.z + 0.042, mouth.z - 0.014, mouth.z - 0.068
    zc = eye.z + 0.016

    def bar(a, z):
        return 0.034 * smooth01((z_lo + 0.030 - z) / 0.050) * max(0.0, math.cos(math.radians(min(a, 90.0))))

    def extra(a, z):
        back = smooth01((a - 112.0) / 48.0)
        if z >= zc:
            return 0.019 * back * max(0.0, 1.0 - (z - zc) / 0.088) ** 1.3
        d = zc - z
        tail = 0.019 * back * (1.0 - smooth01(d / 0.024))
        # (the pods: full a little below the crease, gone by the lower rim; small enough for the helmet to
        # get narrower all the way down from the ears)
        pod = (0.010 * smooth01(d / 0.040) * (1.0 - smooth01((d - 0.070) / 0.075))
               * smooth01((a - 78.0) / 24.0) * (1.0 - smooth01((a - 138.0) / 26.0)))
        return tail + pod
    tuck = lambda a: lerp(lerp(0.15, 0.24, smooth01(a / 80.0)), 0.30, smooth01((a - 95.0) / 60.0))
    shape = dict(p=2.05, q=2.1, tuck=tuck, depth=ze - z_bot, push=bar)
    egg = Egg(cx, hl + 0.023, hl + 0.027, ry, top, ze, extra=extra, **shape)
    n, A0 = 32, 45.0
    rows = ([top] + [lerp(ze, top, u) for u in (0.95, 0.84, 0.69, 0.52, 0.32)]
            + [z_hi, zc, zc - 0.007, eye.z - 0.014, eye.z - 0.038, lerp(eye.z - 0.038, z_lo, 0.5), z_lo,
               z_lo - 0.018, z_lo - 0.037, z_bot])
    # the opening seen from the side is a C: from the brow back to the cheek, then forward along the chin bar
    side = curve([0.0, 0.3, 0.55, 0.8, 1.0], [A0, 55.0, 58.0, 52.0, 43.0])

    def pt(a, z):
        if z < z_hi - 1e-6:
            A = side(min(1.0, (z_hi - z) / (z_hi - z_lo)))
            aa = abs(a)
            aa = aa * A / A0 if aa <= A0 else A + (aa - A0) * (180.0 - A) / (180.0 - A0)
            a = math.copysign(aa, a)
            if abs(z - z_lo) < 1e-6:                   # the top of the chin bar drops toward its nose
                z -= 0.008 * max(0.0, math.cos(math.radians(aa * 90.0 / 43.0))) ** 2
            # cut higher at the nape, clear of the collar (and the head can tip back)
            z_ref = eye.z - 0.038
            if z < z_ref:
                z += 0.034 * smooth01((aa - 90.0) / 60.0) * (z_ref - z) / (z_ref - z_bot)
        return egg.pt(a, z)
    sh = shell('full_shell', n, rows, pt, lambda a, z: not (a < A0 and z_lo < z < z_hi), 'Crew_Helmet', 0.013, 'Crew_Pad')
    snap = onto(sh)
    mb = MB('full_bits')
    for loop in rim_loops(sh, 'Crew_Helmet', 'Crew_Pad'):
        face = max(q.z for q in loop) > eye.z
        B.closed_tube(mb, loop, 0.0032 if face else 0.0024, 'Crew_Plastic', n=6)
    # vent scoop in the middle of the chin bar and a mesh vent on each side of it; the wheel that tightens
    # the helmet, at the nape
    mb.box(snap(egg.pt(0.0, z_lo - 0.031))[0] + X * 0.0005, (0.008, 0.026, 0.010), 'Crew_Plastic', bevel=0.002, segs=1)
    c0 = snap(egg.pt(180.0, ear.z - 0.032))[0]
    mb.lathe([(0.0, 0.0090), (0.0100, 0.0090), (0.0128, 0.0066), (0.0128, -0.004)], c0, -X, 'Crew_Plastic', n=18)
    for sy in (1.0, -1.0):
        nn = normal_at(egg.pt, sy * 36.0, z_lo - 0.028)
        patch(mb, snap.bvh, egg.pt(sy * 36.0, z_lo - 0.028) + nn * 0.05, -nn, Z.cross(nn).normalized(), Z, 0.017, 0.010, 0.0008,
              'Crew_Plastic', cols=3, rows=2)
        # vents on the brow and behind the crown
        patch(mb, snap.bvh, V(cx + 0.050, sy * 0.026, top + 0.2), -Z, Y, X, 0.032, 0.010, 0.0008, 'Crew_Plastic', cols=5, rows=2)
        patch(mb, snap.bvh, V(cx - 0.048, sy * 0.029, top + 0.2), -Z, Y, X, 0.028, 0.012, 0.0008, 'Crew_Plastic', cols=5, rows=2)
    for y in (-0.020, 0.0, 0.020):                      # three slots down the back of the dome
        patch(mb, snap.bvh, V(cx - 0.4, y, eye.z + 0.062 - 6.0 * y * y), X, Y, Z, 0.0075, 0.026, 0.0008, 'Crew_Plastic', cols=2, rows=5)
    # visor: from over the brow to the top of the chin bar, close over the opening
    eggv = Egg(cx, hl + 0.023, hl + 0.027, ry, top, ze, **shape)
    Av, gap, z_piv = 68.0, 0.0040, eye.z + 0.034
    z_vt, z_vb = z_hi + 0.014, z_lo - 0.015
    xt, xb = eggv.pt(0.0, z_vt).x + gap, eggv.pt(0.0, z_vb).x + gap
    prof = curve([z_vb, lerp(z_vb, z_vt, 0.45), z_vt], [xb, lerp(xb, xt, 0.45) + 0.004, xt])
    mv = MB('full_visor')
    visor(mb, mv, eggv, cx, prof, Av, z_vt, z_vb, z_piv - 0.015, 'Crew_Shield', gap=gap, sag=0.005, e=6.0)
    for sy in (1.0, -1.0):
        c0 = eggv.pt(sy * (Av + 3.5), z_piv, out=gap)
        d = normal_at(eggv.pt, sy * (Av + 3.5), z_piv)
        mb.lathe([(0.0, 0.0045), (0.0095, 0.0045), (0.0122, 0.0018), (0.0122, -0.006)], c0, d, 'Crew_Plastic', n=22)
        mb.lathe([(0.0, 0.0064), (0.0036, 0.0060), (0.0048, 0.0042)], c0, d, 'Crew_Frame', n=12)
    return weigh_rigid(join('gear_full', [sh, mb.finish(sharp_angle=50), mv.finish(sharp_angle=180)], arm), 'head', arm)


def gear_leather(F, arm):
    """Leather flying helmet of the 1930s, close to the head, with ear flaps down to the jaw, chin strap,
    and the goggles pushed up on the forehead."""
    eye, ear, mouth = F['eye'], F['ear'], F['mouth']
    cx, hl = head_frame(F)
    top, ze = F['crown'] + 0.007, eye.z + 0.028
    egg = Egg(cx, hl + 0.006, hl + 0.007, F['hw'] + 0.006, top, ze, p=2.2, q=2.1, tuck=0.22, depth=0.11)
    surf = fitted(egg, F, 0.0055)
    z_brow = eye.z + 0.037
    n, A0 = 32, 56.25
    bot = lambda a: lerp(mouth.z - 0.016, ear.z - 0.052, smooth01((abs(a) - 100.0) / 45.0))
    rows = [0.0, 0.07, 0.20, 0.37, 0.55, 0.70, 0.85, 1.0, 1.22, 1.44, 1.66, 1.85, 2.0]

    def pt(a, v):
        if v <= 1.0:
            return surf(a, lerp(z_brow, top, 1.0 - v) if v > 0 else top)
        t = v - 1.0
        A = lerp(57.0, 43.0, smooth01(t))               # the flaps close in over the cheeks
        aa = abs(a)
        aa = aa * A / A0 if aa <= A0 else A + (aa - A0) * (180.0 - A) / (180.0 - A0)
        a = math.copysign(aa, a)
        return surf(a, lerp(z_brow, bot(a), t))
    sh = shell('leather_shell', n, rows, pt, lambda a, v: not (a < A0 and v > 1.0), 'Crew_Leather', 0.0045, 'Crew_Leather')
    snap = onto(sh)
    mb = MB('leather_bits')
    pf, _ = meridian(surf, 0.0, z_brow + 0.004, top - 0.002, top, 14)
    pb, _ = meridian(surf, 180.0, top - 0.002, bot(180.0) + 0.006, top, 16)
    mb.tube([snap(q)[0] for q in pf + [surf(0.0, top)] + pb], 0.0021, 'Crew_Leather', n=5)
    a_ear = math.degrees(math.atan2(ear.y, ear.x - cx))
    for sy in (1.0, -1.0):
        c0 = snap(surf(sy * a_ear, ear.z))[0]
        c0 = V(ear.x - 0.004, c0.y, ear.z)
        d = normal_at(surf, sy * a_ear, ear.z)
        d = V(d.x * 0.3, d.y, d.z * 0.3).normalized()
        hp = max(0.0085, ear.y + 0.0045 - abs(c0.y))
        mb.lathe([(0.0, hp), (0.021, hp), (0.030, hp - 0.003), (0.034, 0.0), (0.034, -0.006)], c0, d, 'Crew_Leather', n=26)
        mb.lathe([(0.0235, hp - 0.0007), (0.0255, hp + 0.0010), (0.0275, hp - 0.0013)], c0, d, 'Crew_Leather', n=26)
    chin_strap(mb, F, V(cx + 0.018, 0.0, mouth.z - 0.004), 0.016, 'Crew_Leather', buckle='Crew_Frame')
    # goggles pushed up: two oval lenses in metal rims on rubber cups, and their strap round the helmet
    zg = z_brow + 0.027
    for sy in (1.0, -1.0):
        a = sy * 21.0
        p0, nn = surf(a, zg), normal_at(surf, a, zg)
        u = Z.cross(nn).normalized()
        w = nn.cross(u)
        rim = [p0 + nn * 0.017 + (u * math.cos(math.tau * k / 24) * 0.0275 + w * math.sin(math.tau * k / 24) * 0.0215) for k in range(24)]
        base = [p0 + nn * 0.0005 + (u * math.cos(math.tau * k / 24) * 0.0325 + w * math.sin(math.tau * k / 24) * 0.0265) for k in range(24)]
        mb.loft([base, [lerp_v(b_, r_, 0.6) + nn * 0.002 for b_, r_ in zip(base, rim)], rim], 'Crew_Plastic', closed=True,
                cap0=True, cap1=True)
        B.closed_tube(mb, rim, 0.0026, 'Crew_Frame', n=6)
        cr = sum(rim, Vector()) / 24
        lens(mb, [cr + (q - cr) * 0.97 + nn * 0.0022 for q in rim], nn, 'Crew_Lens', bulge=0.003, thick=0.002)
    b0, b1 = surf(9.0, zg), surf(-9.0, zg)
    nn = normal_at(surf, 0.0, zg)
    mb.tube([b0 + nn * 0.012, surf(0.0, zg) + nn * 0.015, b1 + nn * 0.012], 0.0032, 'Crew_Plastic', n=6)
    pts, nrm = [], []
    for k in range(33):
        a = lerp(40.0, 320.0, k / 32)
        pts.append(surf(fold(a), zg - 0.002))
        nrm.append(normal_at(surf, fold(a), zg - 0.002))
    strap(mb, pts, nrm, 0.020, 0.0020, 'Crew_Plastic', sink=0.001)
    return weigh_rigid(join('gear_leather', [sh, mb.finish(sharp_angle=50)], arm), 'head', arm)


def lerp_v(a, b, t):
    return a + (b - a) * t


def lens(mb, ring, nrm, mat, bulge=0.0016, thick=0.0014):
    """Lens as a thin closed solid (an open disc can come out facing either way, and then it is not drawn)."""
    m = len(ring)
    c = sum(ring, Vector()) / m
    back = [p - nrm * thick for p in ring]
    mb.faces([c + nrm * bulge] + ring, [[0, i + 1, (i + 1) % m + 1] for i in range(m)], mat)
    mb.faces([c - nrm * thick * 0.5] + back, [[0, (i + 1) % m + 1, i + 1] for i in range(m)], mat)
    mb.faces(ring + back, [[i, m + i, m + (i + 1) % m, (i + 1) % m] for i in range(m)], mat)


def oval(c, ex, ez, rx, rz, e=2.6, n=28):
    """Rounded-rectangle outline in the plane of ex and ez."""
    return [c + ex * (rx * B.sgnpow(math.cos(math.tau * k / n), 2 / e)) + ez * (rz * B.sgnpow(math.sin(math.tau * k / n), 2 / e))
            for k in range(n)]


def gear_headset(F, arm):
    """Aviation headset after the David Clark H10: tall domes with thick ear seals, a steel headband with a
    pillow pad, wire stirrups and a boom microphone."""
    ear, bvh = F['ear'], F['bvh']
    mb = MB('gear_headset')
    # the side of the head round the ear, where the seal sits
    ys = []
    for dx, dz in ((0.034, 0.0), (-0.034, 0.0), (0.0, 0.045), (0.0, -0.045), (0.026, 0.034), (-0.026, 0.034)):
        h = bvh.ray_cast(V(ear.x + dx, 0.3, ear.z + dz), -Y, 0.5)[0]
        if h is not None:
            ys.append(h.y)
    y0 = (sum(ys) / len(ys) if ys else ear.y - 0.014) + 0.001
    cup = V(ear.x + 0.003, 0.0, ear.z - 0.002)
    for sy in (1.0, -1.0):
        d = Y * sy
        c = lambda off: V(cup.x, sy * (y0 + off), cup.z)
        seal = oval(c(0.014), X, Z, 0.038, 0.050)
        mb.loft([oval(c(0.000), X, Z, 0.029, 0.041), oval(c(0.004), X, Z, 0.037, 0.049), seal], 'Crew_Foam', closed=True,
                cap0=True, flip=sy < 0)
        rings = [seal, oval(c(0.0155), X, Z, 0.041, 0.053), oval(c(0.028), X, Z, 0.041, 0.053),
                 oval(c(0.039), X, Z, 0.036, 0.048), oval(c(0.0455), X, Z, 0.024, 0.036), [c(0.047)]]
        mb.loft(rings, 'Crew_Headset', closed=True, flip=sy < 0)
    a = y0 + 0.033
    zc = cup.z + 0.050
    b = F['crown'] + F['hair'] + 0.0155 - zc
    pts, nrm = [], []
    for k in range(21):
        t = math.radians(lerp(-90, 90, k / 20))
        pts.append(V(cup.x, a * math.sin(t), zc + b * math.cos(t)))
        nrm.append(V(0, math.sin(t) / a, math.cos(t) / b).normalized())
    strap(mb, pts, nrm, 0.019, 0.0016, 'Crew_Frame', sink=0.0)
    strap(mb, [p - n_ * 0.0125 for p, n_ in zip(pts[5:16], nrm[5:16])], nrm[5:16], 0.046, 0.0115, 'Crew_Foam', sink=0.0)
    for sy in (1.0, -1.0):
        end = pts[-1] if sy > 0 else pts[0]
        for dx in (-0.045, 0.045):
            piv = V(cup.x + dx, sy * (y0 + 0.024), cup.z + 0.002)
            mb.tube(B.catmull([end, V(cup.x + dx * 0.55, sy * (a + 0.002), zc - 0.010), V(cup.x + dx * 1.02, sy * (y0 + 0.031), cup.z + 0.026), piv], 4),
                    0.0016, 'Crew_Frame', n=5)
            mb.sphere(piv, 0.0042, 'Crew_Frame', seg=8, rings=6)
        mb.box(end - Z * 0.004, (0.012, 0.010, 0.016), 'Crew_Plastic', bevel=0.002, segs=1)
    boom_mic(mb, V(cup.x + 0.030, y0 + 0.030, cup.z - 0.032), F)
    return weigh_rigid(mb.finish(sharp_angle=50), 'head', arm)


def gear_cap(F, arm):
    """Six-panel cap: the crown close to the head, lower at the back, with the strap opening there; a long
    peak, arched across."""
    eye, hair = F['eye'], F['hair']
    cx, hl = head_frame(F)
    top = F['crown'] + hair + 0.007
    egg = Egg(cx, hl + hair + 0.005, hl + hair + 0.005, F['hw'] + hair + 0.006, top, eye.z + 0.030, p=2.15, q=2.2)
    surf = fitted(egg, F, hair + 0.0045)
    zf, zb = eye.z + 0.050, eye.z + 0.022
    rim = lambda a: lerp(zf, zb, (1.0 - math.cos(math.radians(a))) / 2)
    hs = [0.0, 0.07, 0.17, 0.30, 0.45, 0.61, 0.77, 0.89, 1.0]
    pt = lambda a, h: surf(a, top - (top - rim(a)) * h)
    n = 32
    sh = shell('cap_crown', n, hs, pt, lambda a, h: not (a > 168.0 and h > 0.77), 'Crew_Cap', 0.0026, 'Crew_Cap')
    snap = onto(sh)
    mb = MB('cap_bits')
    mb.sphere(snap(V(cx, 0, top))[0] + Z * 0.0008, 0.0070, 'Crew_Cap', seg=12, rings=6, scale=(1, 1, 0.42))
    for a in (0.0, 60.0, 120.0, 180.0, -120.0, -60.0):
        hh = [0.05 + (0.68 if a == 180.0 else 0.93) * k / 15 for k in range(16)]
        mb.tube([snap(pt(a, h))[0] for h in hh], 0.0007, 'Crew_Cap', n=4)
    pts = [pt(fold(a), 0.95) for a in range(156, 205, 6)]
    nrm = [normal_at(surf, fold(a), pts[i].z) for i, a in enumerate(range(156, 205, 6))]
    strap(mb, pts, nrm, 0.012, 0.0016, 'Crew_Plastic', sink=0.0005)
    # peak
    pk = MB('cap_peak')
    ay = F['hw'] + hair + 0.006
    PH = 64.0

    def peak(u, v):
        phi = PH * (2.0 * u - 1.0)
        base = pt(phi, 1.0)
        L = 0.079 * max(0.0, math.cos(math.radians(phi * 90.0 / PH))) ** 0.50
        out = L * v - 0.004
        return base + V(out, 0.0, -0.15 * out - 1.1 * out * out - 0.019 * (base.y / ay) ** 2 * v - 0.0015)
    sheet(pk, 24, 6, peak, 'Crew_Cap')
    po = pk.finish(sharp_angle=180)
    sol = po.modifiers.new('thick', 'SOLIDIFY')
    sol.thickness, sol.offset = 0.0038, 0.0
    B.apply_mods(po)
    resharp(po, 60)
    return weigh_rigid(join('gear_cap', [sh, mb.finish(sharp_angle=50), po], arm), 'head', arm)


def gear_sunhat(F, arm):
    """Cotton bucket hat, as glider pilots wear under the canopy: a flat-topped soft crown and a short brim
    that slopes down."""
    eye, hair = F['eye'], F['hair']
    cx, hl = head_frame(F)
    ax, ay = hl + hair + 0.007, F['hw'] + hair + 0.008
    z_top = F['crown'] + hair + 0.007
    band = lambda a: lerp(eye.z + 0.046, eye.z + 0.031, (1.0 - math.cos(math.radians(a))) / 2)
    crown = [(0.0, 0.0), (0.37, 0.0008), (0.64, 0.0022), (0.80, 0.0052), (0.865, 0.0125), (0.910, 0.0310),
             (0.958, 0.0540), (1.0, None)]
    brim = [(0.009, 0.0055), (0.019, 0.0135), (0.028, 0.0225), (0.036, 0.0320)]
    rows = list(range(len(crown) + len(brim)))

    def pt(a, v):
        c, sn = math.cos(math.radians(a)), math.sin(math.radians(a))
        e = V(B.sgnpow(c, 2 / 2.2), B.sgnpow(sn, 2 / 2.15), 0.0)
        v = int(round(v))
        if v < len(crown):
            s, dz = crown[v]
            z = z_top - dz if dz is not None else band(a)
            # (a soft crown: it leans a little)
            return V(cx + ax * s * e.x + 0.003 * (1 - s), ay * s * e.y, z + 0.0015 * math.sin(math.radians(2 * a + 40)) * s)
        out, drop = brim[v - len(crown)]
        r = V(ax * e.x, ay * e.y, 0.0)
        rn = r.normalized()
        k = out / brim[-1][0]
        wave = 0.0025 * math.sin(math.radians(3 * a + 25)) + 0.0015 * math.sin(math.radians(5 * a + 80))
        return V(cx, 0.0, band(a) - drop + wave * k) + r + rn * (out + 0.002 * k * math.sin(math.radians(2 * a + 10)))
    sh = shell('sunhat', 32, rows, pt, lambda a, v: True, 'Crew_Cap', 0.0030, 'Crew_Cap')
    snap = onto(sh)
    mb = MB('sunhat_bits')
    # seams: round the top panel and where the brim is sewn on; rows of stitching round the brim
    for v, r in ((3, 0.0008), (len(crown) - 1, 0.0011), (len(crown) + 1, 0.00045), (len(crown) + 2, 0.00045)):
        B.closed_tube(mb, [snap(pt(360.0 * k / 64, v))[0] for k in range(64)], r, 'Crew_Cap', n=5)
    return weigh_rigid(join('gear_sunhat', [sh, mb.finish(sharp_angle=60)], arm), 'head', arm)


def gear_glasses(F, arm, name='gear_glasses', style='aviator'):
    """Sunglasses fitted to THIS face (rays against the skin): just clear of brow, cheeks and lashes, tilted
    in at the bottom and wrapping back toward the temples; arms along the side of the head to the ears.
    style 'aviator': big teardrop lenses in a thin wire frame with a double bridge; 'square': thick plastic."""
    C, bvh, ear = F['C'], F['bvh'], F['ear']
    P = lambda x, y, z: C + V(x, y, z)
    wire = style == 'aviator'
    ey = abs(F['eyes']['l'][0].y) + 0.0015
    gz = F['eyes']['l'][0].z - C.z - (0.0045 if wire else 0.002)
    tilt = math.tan(math.radians(9.0 if wire else 7.0))
    kw = 7.0 if wire else 4.5

    def face_x(y, z):
        h = bvh.ray_cast(P(0.30, y, z), -X, 0.6)
        return (h[0].x - C.x) if h[0] is not None else None

    def face_y(x, z, sy):
        h = bvh.ray_cast(P(x, sy * 0.25, z), Y * -sy, 0.5)
        return abs(h[0].y) if h[0] is not None else None

    def outline(sy):
        pts = []
        for k in range(32):
            a = math.tau * k / 32
            c, s = math.cos(a), math.sin(a)                  # c > 0: toward the temple; s > 0: up
            if wire:
                y = 0.0275 * B.sgnpow(c, 0.80)
                z = 0.0235 * B.sgnpow(s, 0.72 if s > 0 else 0.92)
                if s < 0:
                    y += 0.0030 * -s                         # the drop hangs toward the cheek...
                    if c < 0:                                # ...and is cut away along the nose
                        y *= 1.0 - 0.24 * (2 * c * s)
                        z *= 1.0 - 0.10 * (2 * c * s)
            else:
                y = 0.0255 * B.sgnpow(c, 0.60) * (1.0 + 0.10 * s)
                z = 0.0190 * B.sgnpow(s, 0.62) + 0.0018 * c
            pts.append((sy * (ey + y), gz + z))
        return pts

    wrap = lambda y: kw * max(0.0, abs(y) - 0.018) ** 2
    rel = lambda y, z: -wrap(y) + tilt * (z - gz)             # lens surface: x = lx + rel(y, z)
    need = -1.0
    for sy in (1, -1):
        samples = outline(sy)
        cy_ = sy * ey
        samples += [(cy_ + (y - cy_) * f, gz + (z - gz) * f) for y, z in outline(sy) for f in (0.35, 0.7)] + [(cy_, gz)]
        for y, z in samples:
            if abs(y) < 0.011:                               # the flank of the nose: that is for the pads
                continue
            fx = face_x(y, z)
            if fx is not None:
                need = max(need, fx - rel(y, z) + 0.0035)
    ex = max(c.x + r for c, r in F['eyes'].values()) - C.x
    lx = max(need, ex + 0.011 - rel(ey, F['eyes']['l'][0].z - C.z))
    S = lambda y, z, off=0.0: P(lx + rel(y, z) + off, y, z)
    mb = MB(name)
    frame_r = 0.00085 if wire else 0.0018
    fmat = 'Crew_Frame' if wire else 'Crew_Plastic'
    y_in = ey - (0.024 if wire else 0.0245)
    bridge_x = max([lx + rel(y_in, gz) - 0.001] + [fx + 0.003 for fx in (face_x(y, gz + 0.008) for y in (-0.006, 0.0, 0.006)) if fx is not None])
    for sy in (1, -1):
        ol = outline(sy)
        ring = [S(y, z) for y, z in ol]
        if sy < 0:
            ring = ring[::-1]
        lens(mb, ring, X, 'Crew_Lens')
        B.closed_tube(mb, ring, frame_r, fmat, n=6)
        # hinge at the upper outer corner, arm back to the ear and down behind it
        hy, hz = max(ol, key=lambda q: abs(q[0]) + 0.6 * q[1])
        hinge = S(hy, hz) + V(-0.002, sy * 0.002, 0.0)
        armp = [S(hy, hz), hinge]
        x0, x_end = hinge.x - C.x, ear.x - C.x + 0.006
        z_end = ear.z - C.z + 0.027
        for k in range(1, 9):
            t = k / 8
            x = lerp(x0 - 0.004, x_end, t)
            z = lerp(hz, z_end, t)
            fy = face_y(x, z, sy)
            armp.append(P(x, sy * max(abs(hy) + 0.002 + 0.004 * t, (fy + 0.0030) if fy is not None else 0.0), z))
        last = armp[-1]
        armp += [last + V(-0.012, -sy * 0.001, -0.008), last + V(-0.018, -sy * 0.002, -0.022)]
        path = B.catmull(armp, 3)
        if wire:
            mb.tube(path, 0.00085, fmat, n=5)
        else:
            mb.tube(path, 0.0, fmat, n=4, square=(0.0026, 0.0085, 4))
        if wire:                                             # nose pad on its wire
            pad = S(sy * 0.0105, gz - 0.007, -0.0065)
            mb.tube([S(sy * (y_in + 0.002), gz - 0.004), pad], 0.0006, fmat, n=4)
            mb.sphere(pad, 0.0034, 'Crew_Frame', seg=8, rings=6, scale=(0.5, 0.8, 1.4))
    if wire:
        top = [S(-(ey - 0.012), gz + 0.0215), P(bridge_x + 0.001, 0.0, gz + 0.0225), S(ey - 0.012, gz + 0.0215)]
        mb.tube(B.catmull(top, 4), 0.00085, fmat, n=5)
        low = [S(-y_in, gz + 0.006), P(bridge_x, 0.0, gz + 0.010), S(y_in, gz + 0.006)]
        mb.tube(B.catmull(low, 4), 0.00085, fmat, n=5)
    else:
        low = [S(-y_in, gz + 0.010), P(bridge_x + 0.0005, 0.0, gz + 0.0125), S(y_in, gz + 0.010)]
        mb.tube(B.catmull(low, 4), 0.0, fmat, n=4, square=(0.0042, 0.0075, 4))
    print('  %s: lens x=%.4f (skin needs %.4f), bridge x=%.4f' % (name, lx, need, bridge_x))
    return weigh_rigid(mb.finish(sharp_angle=55), 'head', arm)


# ---------------------------------------------------------------------------
# Measures for the simulator (three.js frame: +X forward, +Y up, +Z right), export
# ---------------------------------------------------------------------------
def gl(v):
    return [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]


def export(pid, arm, info):
    arm['crew'] = json.dumps(dict(
        id=pid, woman=PEOPLE[pid]['macro']['gender'] < 0.5, back=BACK_REF, eye=gl(info['eye']),
        palm={s: gl(info['hands'][s]['palm']) for s in 'lr'}, thigh=info['thigh'],
        sole={s: dict(ball=gl(d['ball']), heel=gl(d['heel']), dir=gl(d['dir']), up=gl(d['up']))
              for s, d in info['soles'].items()}), separators=(',', ':'))
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, pid + '.glb')
    for o in bpy.context.scene.objects:
        o.hide_render = False
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=False,
                              export_extras=True, export_cameras=False, export_lights=False, use_selection=False,
                              export_animations=False, export_skins=True, export_texcoords=False,
                              export_normals=True, export_materials='EXPORT')
    print('  wrote %s (%.2f MB)' % (path, os.path.getsize(path) / 1e6))


# ---------------------------------------------------------------------------
# Previews
# ---------------------------------------------------------------------------
VIEWS = {
    'front': dict(loc=(2.3, 0.9, 0.75), target=(0.25, 0.0, 0.22), lens=50),
    'side': dict(loc=(0.3, 2.6, 0.35), target=(0.3, 0.0, 0.22), lens=55),
    'back': dict(loc=(-1.9, -1.2, 0.9), target=(0.15, 0.0, 0.3), lens=50),
    'eye': dict(loc=None, target=(0.45, 0.0, 0.05), lens=14, first=True),
    'hands': dict(loc=None, target=(0.3, 0.06, 0.12), lens=24, first=True),
    'head': dict(loc=(0.75, 0.42, 0.78), target=(-0.06, 0.0, 0.66), lens=70),
    'face': dict(loc=(0.95, 0.12, 0.72), target=(-0.02, 0.0, 0.68), lens=90),
    'profile': dict(loc=(-0.03, 1.25, 0.70), target=(-0.03, 0.0, 0.685), lens=95),
    'rear': dict(loc=(-0.85, 0.55, 0.84), target=(-0.05, 0.0, 0.67), lens=75),
    # close-ups of the ends of the garments, where the trim bands go (`bone`: aim at that joint, from `off`)
    'cuff': dict(bone='hand_l', off=(0.02, 0.20, 0.20), lens=85),
    'boots': dict(bone='foot_l', off=(0.30, 0.42, 0.16), lens=60),
}
FIRST_HIDDEN = ('head', 'hair', 'hair_flat', 'eyes')


def render(pid, info, only=None, gear=('helmet', 'glasses'), bare=False):
    scn = bpy.context.scene
    B.setup_render(scn)
    scn.render.resolution_x, scn.render.resolution_y = 1100, 900
    cam = bpy.data.objects.get('PreviewCam')
    if cam is None:
        coll, cam = B.setup_studio(scn)
        cam.name = 'PreviewCam'
        for o in coll.objects:
            if o.name.startswith('ground'):
                o.location.z += 0.55          # floor just under the boots
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    tag = '' if gear == ('helmet', 'glasses') and not bare else '_' + '-'.join(gear or ('none',)) + ('-bare' if bare else '')
    for name, v in VIEWS.items():
        if only and name not in only:
            continue
        first = v.get('first', False)
        for o in scn.objects:
            if o.name.startswith('gear_'):
                o.hide_render = first or o.name[5:] not in gear
            elif o.name in FIRST_HIDDEN:
                o.hide_render = first
                helmet = any(g in ('helmet', 'leather', 'full') for g in gear)
                hat = any(g in ('cap', 'sunhat') for g in gear)
                if o.name == 'hair':
                    o.hide_render = first or helmet or hat
                elif o.name == 'hair_flat':
                    o.hide_render = first or helmet or not hat
            elif o.name in ('hands', 'gloves'):
                o.hide_render = (o.name == 'hands') != bare
        if 'bone' in v:
            rig = next(o for o in scn.objects if o.type == 'ARMATURE')
            at = rig.matrix_world @ rig.pose.bones[v['bone']].head
            B.aim(cam, tuple(at + Vector(v['off'])), tuple(at), v.get('lens', 50))
        else:
            B.aim(cam, v['loc'] or tuple(info['eye']), v['target'], v.get('lens', 50))
        cam.data.clip_start = 0.02
        scn.render.filepath = os.path.join(PREVIEW_DIR, '%s_%s%s.png' % (pid, name, tag))
        bpy.ops.render.render(write_still=True)
        print('rendered', scn.render.filepath)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def build(pid):
    spec = PEOPLE[pid]
    scn = B.reset_scene()
    MATS.clear()                 # (the scene reset removed the materials of the previous person)
    import addon_utils
    addon_utils.enable('bl_ext.blender_org.mpfb', default_set=False)
    B.build_materials()
    ensure_materials(spec)
    body, arm, info = make_person(pid, spec)
    info['hands'] = pose_seated(arm)
    Mh = arm.pose.bones['head'].matrix @ arm.data.bones['head'].matrix_local.inverted()
    info['eyes'] = {s: (Mh @ c, r) for s, (c, r) in info['eyes_rest'].items()}
    info['eye'] = (info['eyes']['l'][0] + info['eyes']['r'][0]) * 0.5
    rebind(arm, [body])
    add_twist(arm, body)
    # (on the body, before anything is cut from it: suit, pockets and belts all take these weights)
    hips = [arm.data.bones['thigh_' + sd].head_local.copy() for sd in 'lr']
    smooth_weights(body, ['pelvis', 'spine_01', 'thigh_l', 'thigh_r'], hips, 0.17)
    for p in body.data.polygons:
        p.use_smooth = True
    suit, _surf = build_suit(body, arm, info)
    # how far the top of each thigh is above the line from hip to knee, halfway: where a hand rests
    info['thigh'] = {}
    sb = bvh_of(suit, [w > 0.5 for w in region_weight(suit, LEGS)])       # (the legs alone: the forearms are above)
    for sd in 'lr':
        hp = arm.matrix_world @ arm.pose.bones['thigh_' + sd].head
        kn = arm.matrix_world @ arm.pose.bones['calf_' + sd].head
        ax = (kn - hp).normalized()
        upv = (Z - ax * ax.z).normalized()
        mid = (hp + kn) * 0.5
        hit = sb.ray_cast(mid + upv * 0.4, -upv, 1.0)[0]
        info['thigh'][sd] = round((hit - mid).dot(upv), 4) if hit is not None else 0.09
    print('  thigh top above the hip-knee line: l %.3f r %.3f' % (info['thigh']['l'], info['thigh']['r']))
    hands, gloves = build_hands(body, arm, info)
    boots = build_boots(body, arm, info)
    harness = build_harness(suit, arm)
    head, eyes, hair, hair_flat, F = build_head(body, arm, info, spec)
    gear = [gear_helmet(F, arm), gear_leather(F, arm), gear_full(F, arm), gear_headset(F, arm), gear_cap(F, arm),
            gear_sunhat(F, arm), gear_glasses(F, arm), gear_glasses(F, arm, 'gear_shades', 'square')]
    bpy.data.objects.remove(body)
    keep = {arm, suit, hands, gloves, boots, harness, head, eyes, hair, hair_flat, *gear}
    for o in list(scn.objects):
        if o not in keep:
            print('  !! stray object removed:', o.name)
            bpy.data.objects.remove(o)
    for o in keep - {arm}:
        clean_groups(o, arm)
        for p in o.data.polygons:
            p.use_smooth = True
        print('  %-13s %6d verts %6d faces  %s' % (o.name, len(o.data.vertices), len(o.data.polygons),
                                                  ','.join(m.name[5:] for m in o.data.materials if m)))
    return scn, arm, info


def main():
    only = arg('--only')
    ids = only.split(',') if only else list(PEOPLE)
    for pid in ids:
        print('=== crew', pid)
        scn, arm, info = build(pid)
        try:
            bpy.context.preferences.filepaths.save_version = 0
        except Exception:
            pass
        export(pid, arm, info)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'crew_%s.blend' % pid))
        if B.DO_PREVIEWS:
            pv, pg = arg('--views'), arg('--gear', 'helmet,glasses')
            for gs in pg.split('/'):                      # several outfits: --gear helmet,glasses/headset,cap/none
                render(pid, info, set(pv.split(',')) if pv else None,
                       tuple(g for g in gs.split(',') if g != 'none'), '--bare' in ARGV)


if __name__ == '__main__':
    main()
