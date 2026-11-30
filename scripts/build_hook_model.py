"""
Build public/models/jomon-fish-hook.glb from two museum photographs.

    python3 scripts/build_hook_model.py

Method (a reconstruction, not a scan):
 1. Segment the bone from the grey card in the front and back photos.
 2. Mirror the back photo and register it to the front (rotation, scale,
    shift) by maximising silhouette overlap.
 3. Calibrate scale from the museum dimensions (L 6.0 cm, W 4.1 cm), using
    the usual museum convention: L = greatest length (maximum Feret
    diameter), W = extent perpendicular to it. Each gives a px/cm estimate;
    their agreement is reported as a check, and their mean is used.
 4. Thickness is not recorded, so the hook is "inflated" from its outline
    with a round-to-oval cross-section: at each point the half-thickness is
    sqrt(d * (2R - d)) * THICKNESS, d = distance to the edge, R = local
    half-width (smoothed so it doesn't jump between medial branches), capped
    at MAX_THICKNESS_M. This part is conjecture and is labelled as such.
 5. Front surface uses the front photo; back surface uses the registered
    back photo (one texture atlas, side by side). Because the two photos
    were lit differently, both are given a shared broad tone (fine detail
    kept), and the faces cross-fade toward the rim so they meet seamlessly.
    Written as binary glTF.

Requires numpy, scipy and Pillow (not needed by the website itself).
"""
import json
import struct
import sys
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).parent))
from hook_lib import load_rgb, segment  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'jomon-fish-hook'
OUT = ROOT / 'public' / 'models' / 'jomon-fish-hook.glb'
DEBUG = Path(sys.argv[1]) if len(sys.argv) > 1 else None

MUSEUM_L_CM = 2.375 * 2.54   # record: L. 2 3/8 in. (the cm values are rounded)
MUSEUM_W_CM = 1.625 * 2.54   # record: W. 1 5/8 in.
GRID = 5            # mesh sample spacing in front-photo pixels (~0.33 mm)
THICKNESS = 0.85    # cross-section depth as a fraction of width (slightly oval)
MAX_THICKNESS_M = 0.0048  # carved hooks are fairly even; cap the bend/knob/barb root
MARGIN = 24         # crop margin around the hook (px)
EDGE_ERODE = 3      # ignore the outer px of the photo when sampling colour (grey-card fringe)
CREDIT = '[PLACEHOLDER] Photographs: museum name, accession number, licence'

# Surface loss on the knob: where the thin outer layer of bone has flaked
# away, the photos show dark, ragged patches (soil in the hollow). These are
# rendered as shallow flake scars: a softened dent in the geometry plus a
# pixel-sharp normal map so the scar edges catch the light.
KNOB_CM = 1.3          # how far down from the top of the hook counts as the knob
LOSS_DARKNESS = 0.78   # darker than this fraction of the surrounding bone = loss
LOSS_DEPTH_M = 0.00025 # 0.25 mm deep


def affine_warp(img, angle_deg, scale, centre_out, centre_in, out_shape, order=1):
    """Sample `img` so that output pixel p maps to input: centre_in + R(angle)/scale (p - centre_out)."""
    a = np.deg2rad(angle_deg)
    rot = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]) / scale
    offset = np.asarray(centre_in) - rot @ np.asarray(centre_out)
    if img.ndim == 2:
        return ndi.affine_transform(img.astype(np.float32), rot, offset, output_shape=out_shape, order=order)
    return np.stack([ndi.affine_transform(img[..., c], rot, offset, output_shape=out_shape, order=order)
                     for c in range(img.shape[2])], -1)


def register(front_mask, back_mask):
    """Find angle/scale/shift mapping the (already mirrored) back mask onto the front mask."""
    cf = np.array(ndi.center_of_mass(front_mask))
    cb = np.array(ndi.center_of_mass(back_mask))
    s0 = np.sqrt(front_mask.sum() / back_mask.sum())
    f = 4  # coarse search on downsampled masks
    small_front = front_mask[::f, ::f]
    best = (-1, None)
    for ang in np.arange(-12, 12.01, 0.5):
        for s in s0 * np.arange(0.94, 1.061, 0.01):
            # output pixels are downsampled by f, so the scale is divided by f
            w = affine_warp(back_mask, ang, s / f, cf / f, cb, small_front.shape, order=0) > 0.5
            iou = (w & small_front).sum() / (w | small_front).sum()
            if iou > best[0]:
                best = (iou, (ang, s))
    ang, s = best[1]
    # fine search with shifts at full resolution
    best = (-1, None)
    for da in np.arange(-0.6, 0.61, 0.2):
        for ds in np.arange(-0.008, 0.0081, 0.004):
            for dy in range(-6, 7, 2):
                for dx in range(-6, 7, 2):
                    co = cf + np.array([dy, dx])
                    w = affine_warp(back_mask, ang + da, s * (1 + ds), co, cb, front_mask.shape, order=0) > 0.5
                    iou = (w & front_mask).sum() / (w | front_mask).sum()
                    if iou > best[0]:
                        best = (iou, (ang + da, s * (1 + ds), co))
    return best[0], best[1], cb


def calibrate(mask):
    """px-per-cm from the museum L (greatest length) and W (perpendicular extent)."""
    ys, xs = np.nonzero(mask)
    pts = np.stack([xs, ys], 1).astype(np.float64)
    pts -= pts.mean(0)
    best = None
    for ang in np.arange(-90, 90, 0.25):
        a = np.deg2rad(ang)
        r = pts @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
        length, width = np.ptp(r[:, 1]), np.ptp(r[:, 0])
        if best is None or length > best[1]:
            best = (ang, length, width)
    ang, length, width = best
    px_l = length / MUSEUM_L_CM
    px_w = width / MUSEUM_W_CM
    mean = (px_l + px_w) / 2
    return ang, mean, abs(px_l - px_w) / mean


LIGHT_SIGMA = 14    # px; broader than this counts as "lighting", finer as surface detail
BLEND_START = 0.75  # start cross-fading front/back where the surface has dropped below this fraction of its peak
BLEND_POWER = 1.6   # how quickly the fade ramps up toward the rim


def even_out_lighting(F, B, mask):
    """The two photos were lit differently, so each face carries a broad
    brighter/darker cast the other doesn't. Remove each photo's own broad
    tone (a blur at LIGHT_SIGMA, computed only inside the outline) and give
    both the same shared tone, keeping fine detail (stains, ink, grain)."""
    w = mask.astype(np.float32)[..., None]
    def low(x):
        num = np.stack([ndi.gaussian_filter(x[..., c] * w[..., 0], LIGHT_SIGMA) for c in range(3)], -1)
        den = ndi.gaussian_filter(w[..., 0], LIGHT_SIGMA)[..., None]
        return num / np.maximum(den, 1e-6)
    lf, lb = np.maximum(low(F), 1), np.maximum(low(B), 1)
    shared = (lf + lb) / 2
    return F * np.clip(shared / lf, 0.6, 1.6), B * np.clip(shared / lb, 0.6, 1.6)


def blend_toward_rim(F, B, rise):
    """Cross-fade the two faces as the surface curves away toward the rim,
    reaching an exact 50/50 mix at the rim itself, so both halves meet with
    the same colour and there is no visible seam."""
    a = 0.5 * np.clip(1 - rise / BLEND_START, 0, 1) ** BLEND_POWER
    a = a[..., None]
    return (1 - a) * F + a * B, (1 - a) * B + a * F


def bleed(rgb, mask):
    """Fill the background with the nearest hook colour so texture edges don't pick up grey card."""
    _, idx = ndi.distance_transform_edt(~mask, return_indices=True)
    return rgb[idx[0], idx[1]]


def thickness_map(mask, px_per_m):
    """Half-thickness (px) at every pixel of the outline, and the fraction of
    the local maximum it reaches (0 at the rim, ~1 along the middle)."""
    d = ndi.distance_transform_edt(mask) - 0.5
    d = np.clip(d, 0, None)
    # local half-width R: d at the nearest medial point (local maximum of d)
    medial = mask & (d >= ndi.maximum_filter(d, size=3) - 1e-6) & (d > 1)
    _, idx = ndi.distance_transform_edt(~medial, return_indices=True)
    R = d[idx[0], idx[1]]
    # R copied from the nearest medial point is piecewise constant and jumps
    # where the nearest branch changes; smooth it (and the result) inside the mask.
    w = mask.astype(float)
    smooth = lambda a, sig: ndi.gaussian_filter(a * w, sig) / np.maximum(ndi.gaussian_filter(w, sig), 1e-6)
    R = np.maximum(smooth(R, 6), 1e-3)
    dd = np.minimum(d, R)
    half = np.sqrt(np.clip(dd * (2 * R - dd), 0, None)) * THICKNESS
    half = smooth(half, 1.5)
    cap = MAX_THICKNESS_M / 2 * px_per_m
    half = np.minimum(half, cap)
    peak = np.minimum(R * THICKNESS, cap)
    return half, np.clip(half / np.maximum(peak, 1e-6), 0, 1)


def surface_loss(rgb, core, region, px_per_m):
    """Depth map (px) of flake scars: patches clearly darker than the bone
    around them, inside `region`. Returns (crisp, soft) versions: crisp for
    the normal map, soft for the geometry (the mesh is too coarse for sharp edges)."""
    lum = rgb.mean(-1)
    w = core.astype(float)
    local = ndi.gaussian_filter(lum * w, 12) / np.maximum(ndi.gaussian_filter(w, 12), 1e-6)
    loss = core & region & (lum < LOSS_DARKNESS * local)
    loss = ndi.binary_opening(loss, iterations=1)   # drop single-pixel specks
    loss = ndi.binary_dilation(loss, iterations=1)  # scars are a little wider than their dark centre
    depth = LOSS_DEPTH_M * px_per_m
    crisp = np.clip(ndi.gaussian_filter(loss.astype(float), 0.8), 0, 1) * depth
    soft = np.clip(ndi.gaussian_filter(loss.astype(float), 2.5) * 1.6, 0, 1) * depth
    return crisp, soft


def normal_map(height):
    """Tangent-space normal map (glTF convention: +x right, +y up, +z out)
    from a height map in px. Image rows run down, so +y = -row."""
    gy, gx = np.gradient(height)
    n = np.stack([-gx, gy, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).round().astype(np.uint8)


def build_mesh(mask, half, px_per_m, dent_front, dent_back):
    H, W = mask.shape
    gy, gx = np.mgrid[0:H:GRID, 0:W:GRID]
    inside = mask[gy, gx]
    # grid points on the silhouette edge (an outside 4-neighbour on the grid)
    pad = np.pad(inside, 1)
    edge = inside & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])

    pos = np.zeros(gy.shape + (2,))
    pos[..., 0] = gx
    pos[..., 1] = gy
    # smooth the stair-stepped outline: relax edge points toward their edge neighbours
    for _ in range(4):
        acc = np.zeros_like(pos)
        cnt = np.zeros(gy.shape)
        e = np.pad(edge, 1)
        p = np.pad(pos, ((1, 1), (1, 1), (0, 0)))
        for oy in (-1, 0, 1):
            for ox in (-1, 0, 1):
                if oy == 0 and ox == 0:
                    continue
                m = e[1 + oy:1 + oy + gy.shape[0], 1 + ox:1 + ox + gy.shape[1]]
                acc += p[1 + oy:1 + oy + gy.shape[0], 1 + ox:1 + ox + gy.shape[1]] * m[..., None]
                cnt += m
        upd = edge & (cnt > 0)
        avg = acc[upd] / cnt[upd][:, None]
        pos[upd] = 0.5 * pos[upd] + 0.5 * avg

    # Each face is pushed in where it has surface loss (never more than 40%
    # of the local half-thickness, so the faces can't meet).
    z = half[gy, gx]
    zf = z - np.minimum(dent_front[gy, gx], 0.4 * z)
    zb = z - np.minimum(dent_back[gy, gx], 0.4 * z)
    zf[edge] = 0.0
    zb[edge] = 0.0

    ids = -np.ones(gy.shape, int)
    ids[inside] = np.arange(inside.sum())
    n = inside.sum()
    P = pos[inside]
    Zf = zf[inside]
    Zb = zb[inside]

    tris = []
    a = ids[:-1, :-1]; b = ids[:-1, 1:]; c = ids[1:, :-1]; e2 = ids[1:, 1:]
    for (p0, p1, p2, p3) in zip(a.ravel(), b.ravel(), c.ravel(), e2.ravel()):
        inn = [p0 >= 0, p1 >= 0, p2 >= 0, p3 >= 0]
        k = sum(inn)
        # image y points down; with y flipped later, (p0, p2, p1) is counter-clockwise from +z
        if k == 4:
            tris += [(p0, p2, p1), (p1, p2, p3)]
        elif k == 3:
            q = [v for v, ok in zip((p0, p1, p3, p2), inn[:2] + [inn[3], inn[2]]) if ok]
            # q is in clockwise image order (p0,p1,p3,p2); reverse for CCW after y flip
            tris.append((q[0], q[2], q[1]))
    tris = np.array(tris, np.uint32)

    # Front and back vertices (separate copies so each side gets its own UVs).
    cx, cy = (P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2
    X = (P[:, 0] - cx) / px_per_m
    Y = -(P[:, 1] - cy) / px_per_m
    front = np.stack([X, Y, Zf / px_per_m], 1)
    back = np.stack([X, Y, -Zb / px_per_m], 1)
    positions = np.concatenate([front, back]).astype(np.float32)
    indices = np.concatenate([tris, tris[:, [0, 2, 1]] + n]).astype(np.uint32)
    return positions, indices, P, n


def vertex_normals(pos, idx):
    tri = pos[idx]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    nrm = np.zeros_like(pos)
    for k in range(3):
        np.add.at(nrm, idx[:, k], fn)
    l = np.linalg.norm(nrm, axis=1, keepdims=True)
    return (nrm / np.where(l == 0, 1, l)).astype(np.float32)


def write_glb(path, positions, normals, uvs, indices, jpeg_bytes, normal_png):
    chunks = []
    views = []

    def add(data, target=None):
        off = sum(len(c) for c in chunks)
        chunks.append(data + b'\0' * (-len(data) % 4))
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target:
            v['target'] = target
        views.append(v)
        return len(views) - 1

    vp = add(positions.tobytes(), 34962)
    vn = add(normals.tobytes(), 34962)
    vt = add(uvs.astype(np.float32).tobytes(), 34962)
    small = len(positions) < 65536
    idx_bytes = indices.astype(np.uint16 if small else np.uint32).tobytes()
    vi = add(idx_bytes, 34963)
    vimg = add(jpeg_bytes)
    vnrm = add(normal_png)
    gltf = {
        'asset': {'version': '2.0', 'generator': 'build_hook_model.py', 'copyright': CREDIT,
                  'extras': {'method': 'two-photo silhouette inflation; outline and colour from photographs, '
                                       'thickness and side surfaces conjectural; not a 3D scan'}},
        'scene': 0,
        'scenes': [{'nodes': [0]}],
        'nodes': [{'mesh': 0, 'name': 'jomon-fish-hook'}],
        'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2},
                                    'indices': 3, 'material': 0}]}],
        'materials': [{'name': 'bone', 'pbrMetallicRoughness': {
            'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 0.72},
            'normalTexture': {'index': 1, 'scale': 1.0}}],
        'textures': [{'source': 0, 'sampler': 0}, {'source': 1, 'sampler': 0}],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
        'images': [{'bufferView': vimg, 'mimeType': 'image/jpeg'},
                   {'bufferView': vnrm, 'mimeType': 'image/png'}],
        'accessors': [
            {'bufferView': vp, 'componentType': 5126, 'count': len(positions), 'type': 'VEC3',
             'min': positions.min(0).tolist(), 'max': positions.max(0).tolist()},
            {'bufferView': vn, 'componentType': 5126, 'count': len(normals), 'type': 'VEC3'},
            {'bufferView': vt, 'componentType': 5126, 'count': len(uvs), 'type': 'VEC2'},
            {'bufferView': vi, 'componentType': 5123 if small else 5125, 'count': int(indices.size), 'type': 'SCALAR'},
        ],
        'bufferViews': views,
        'buffers': [{'byteLength': sum(len(c) for c in chunks)}],
    }
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    binary = b''.join(chunks)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(binary), b'BIN\0') + binary)


def main():
    front = load_rgb(SRC / 'front.png')
    back = load_rgb(SRC / 'back.png')[:, ::-1]  # mirror: the back photo shows the hook flipped
    fm = segment(front)
    bm = segment(back)

    iou, (ang, s, co), cb = register(fm, bm)
    back_reg = affine_warp(back, ang, s, co, cb, fm.shape)
    bm_reg = affine_warp(bm, ang, s, co, cb, fm.shape, order=0) > 0.5

    cal_ang, px_per_cm, disagreement = calibrate(fm)
    px_per_m = px_per_cm * 100

    # Crop to the hook and build the atlas [front | back] with colour bleed.
    ys, xs = np.nonzero(fm)
    y0, y1 = max(0, ys.min() - MARGIN), min(fm.shape[0], ys.max() + MARGIN)
    x0, x1 = max(0, xs.min() - MARGIN), min(fm.shape[1], xs.max() + MARGIN)
    # Sample colour only from slightly eroded masks: the outermost pixels mix
    # in grey card, and the straight-on projection stretches them over the sides.
    f_core = ndi.binary_erosion(fm, iterations=EDGE_ERODE)
    b_core = ndi.binary_erosion(bm_reg & fm, iterations=EDGE_ERODE)
    # The back photo has a slightly different white balance; match its
    # per-channel mean and spread to the front so there's no colour step at the rim.
    fv, bv = front[f_core], back_reg[b_core]
    back_matched = (back_reg - bv.mean(0)) / bv.std(0) * fv.std(0) + fv.mean(0)
    F = bleed(front, f_core)[y0:y1, x0:x1]
    B = bleed(back_matched, b_core)[y0:y1, x0:x1]
    mask = fm[y0:y1, x0:x1]
    half, rise = thickness_map(mask, px_per_m)

    # Surface loss on the knob (top KNOB_CM of the hook), detected separately
    # on each face from its own photo, before any tone adjustments.
    rows = np.arange(mask.shape[0])[:, None]
    knob = np.broadcast_to(rows < (ys.min() - y0) + KNOB_CM * px_per_cm, mask.shape)
    crisp_f, soft_f = surface_loss(F, f_core[y0:y1, x0:x1], knob, px_per_m)
    crisp_b, soft_b = surface_loss(B, b_core[y0:y1, x0:x1], knob, px_per_m)
    normals_img = np.concatenate([normal_map(-crisp_f), normal_map(-crisp_b)], 1)
    nbuf = BytesIO()
    Image.fromarray(normals_img).save(nbuf, 'PNG', optimize=True)

    F, B = even_out_lighting(F, B, mask)
    F, B = blend_toward_rim(F, B, rise)
    atlas = np.concatenate([F, B], 1).clip(0, 255).astype(np.uint8)
    buf = BytesIO()
    Image.fromarray(atlas).save(buf, 'JPEG', quality=92)

    positions, indices, P, n = build_mesh(mask, half, px_per_m, soft_f, soft_b)
    cw, ch = x1 - x0, y1 - y0
    u = P[:, 0] / cw
    v = P[:, 1] / ch  # glTF UV origin is top-left, same as the image
    uv_front = np.stack([u * 0.5, v], 1)
    uv_back = np.stack([0.5 + u * 0.5, v], 1)
    uvs = np.concatenate([uv_front, uv_back])
    normals = vertex_normals(positions, indices)
    # Front and back copies of each rim vertex have separate normals, which
    # shows as a dark crease around the edge; give both their average.
    rim = np.where(positions[:n, 2] == 0)[0]
    shared = normals[rim] + normals[rim + n]
    shared /= np.maximum(np.linalg.norm(shared, axis=1, keepdims=True), 1e-9)
    normals[rim] = normals[rim + n] = shared
    OUT.parent.mkdir(parents=True, exist_ok=True)
    write_glb(OUT, positions, normals, uvs, indices, buf.getvalue(), nbuf.getvalue())

    ext = positions.max(0) - positions.min(0)
    report = {
        'back_registration': {'iou': round(float(iou), 4), 'angle_deg': round(float(ang), 2), 'scale': round(float(s), 4)},
        'calibration': {'greatest_length_axis_deg': float(cal_ang), 'px_per_cm': round(float(px_per_cm), 2),
                        'L_vs_W_scale_disagreement': f'{disagreement:.1%}'},
        'model_extent_cm': {'x': round(float(ext[0] * 100), 2), 'y': round(float(ext[1] * 100), 2),
                            'z_thickness_max': round(float(ext[2] * 100), 2)},
        'surface_loss_px': {'front': int((crisp_f > 0.5 * crisp_f.max()).sum()) if crisp_f.max() > 0 else 0,
                            'back': int((crisp_b > 0.5 * crisp_b.max()).sum()) if crisp_b.max() > 0 else 0},
        'vertices': int(len(positions)), 'triangles': int(len(indices)),
        'file_kb': OUT.stat().st_size // 1024,
    }
    print(json.dumps(report, indent=2))

    if DEBUG:
        DEBUG.mkdir(parents=True, exist_ok=True)
        ov = np.zeros(fm.shape + (3,), np.uint8)
        ov[fm] = [255, 80, 80]
        ov[bm_reg] = ov[bm_reg] // 2 + np.array([0, 120, 255], np.uint8) // 2
        Image.fromarray(ov[y0:y1, x0:x1]).save(DEBUG / 'registration_overlay.png')
        Image.fromarray(atlas).save(DEBUG / 'atlas.jpg')
        Image.fromarray(normals_img).save(DEBUG / 'normals.png')
        loss_vis = np.concatenate([crisp_f, crisp_b], 1)
        Image.fromarray((loss_vis / max(loss_vis.max(), 1e-6) * 255).astype(np.uint8)).save(DEBUG / 'surface_loss.png')


if __name__ == '__main__':
    main()
