"""Procedural renderer for training data: stickerless 3x3 cubes held by fingers.

Everything is generated here; no photographs or third-party assets are used.
Labels are the visible stickers: centre and the two projected edge vectors.
"""
import cv2
import numpy as np

SIZE = 192  # training crop, in network input pixels (half of the 960 px analysis frame)

# Stickerless speed-cube colours (RGB); jittered per sample.
BASE = np.array([[235, 235, 238], [228, 232, 50], [222, 35, 55], [250, 115, 30], [30, 195, 85], [30, 100, 210]], float)


def rotation(rng):
    q = rng.normal(size=4)
    q /= np.linalg.norm(q)
    w, x, y, z = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def axis_rotation(axis, angle):
    c, s = np.cos(angle), np.sin(angle)
    m = np.eye(3)
    i, j = [k for k in range(3) if k != axis]
    m[i, i] = c
    m[j, j] = c
    m[i, j] = -s
    m[j, i] = s
    return m


def rounded_square(half, radius, steps=4):
    points = []
    for cx, cy, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for a in np.radians(np.linspace(start, start + 90, steps)):
            points.append((cx * (half - radius) + radius * np.cos(a), cy * (half - radius) + radius * np.sin(a)))
    return np.array(points)


def background(rng, size):
    base = rng.uniform(20, 235, 3) if rng.random() < 0.6 else np.full(3, rng.uniform(90, 225)) + rng.normal(0, 8, 3)
    img = np.ones((size, size, 3)) * base
    ramp = np.linspace(-1, 1, size)
    img += (ramp[None, :, None] * rng.normal(0, 25) + ramp[:, None, None] * rng.normal(0, 25))
    img = np.clip(img, 0, 255).astype(np.uint8)
    for _ in range(rng.integers(0, 14)):
        color = [int(v) for v in (BASE[rng.integers(6)] if rng.random() < 0.25 else rng.uniform(0, 255, 3))]
        center = (int(rng.integers(size)), int(rng.integers(size)))
        if rng.random() < 0.5:
            box = cv2.boxPoints((center, (float(rng.uniform(6, 70)), float(rng.uniform(6, 70))), float(rng.uniform(0, 180))))
            cv2.fillConvexPoly(img, box.astype(np.int32), color, cv2.LINE_AA)
        else:
            cv2.ellipse(img, center, (int(rng.integers(4, 50)), int(rng.integers(4, 50))), float(rng.uniform(0, 180)), 0, 360, color, -1, cv2.LINE_AA)
    return img


def skin(rng):
    tone = rng.uniform(0.45, 1.1)
    return [float(np.clip(c * tone + rng.normal(0, 6), 0, 255)) for c in (205, 150, 125)]


def finger(img, ids, rng, start, end, width):
    """A shaded capsule. It also erases sticker ids, so hidden stickers are not labelled."""
    color = skin(rng)
    for scale, shade in ((1.0, 0.78), (0.72, 0.93), (0.4, 1.05)):
        w = max(2, int(width * scale))
        cv2.line(img, start, end, [min(255, c * shade) for c in color], w, cv2.LINE_AA)
    cv2.line(ids, start, end, 0, int(width))


def sample(rng, size=SIZE):
    img = background(rng, size)
    ids = np.zeros((size, size), np.uint8)
    palette = np.clip(BASE * rng.uniform(0.75, 1.1) + rng.normal(0, 14, (6, 3)), 0, 255)
    labels = []
    if rng.random() < 0.93:
        edge = rng.uniform(62, 190)  # apparent cube edge in pixels
        distance = rng.uniform(7, 25)
        focal = edge * distance / 3.0
        center = rng.uniform(size * 0.15, size * 0.85, 2)
        R = rotation(rng)
        # Bias towards views with one dominant face, as in real solves.
        if rng.random() < 0.6:
            face = rng.integers(3)
            tilt = axis_rotation(0, rng.normal(0, 0.55)) @ axis_rotation(1, rng.normal(0, 0.55)) @ axis_rotation(2, rng.uniform(0, 2 * np.pi))
            front = [np.eye(3), axis_rotation(0, np.pi / 2), axis_rotation(1, np.pi / 2)][face]
            R = tilt @ front
        turning = rng.random() < 0.3
        t_axis, t_layer, t_angle = rng.integers(3), rng.integers(-1, 2), rng.uniform(0.08, 1.49) * rng.choice([-1, 1])
        twist = axis_rotation(t_axis, t_angle)
        per_cell = rng.random() < 0.8
        face_color = rng.integers(6, size=6)
        half, radius = rng.uniform(0.43, 0.49), rng.uniform(0.04, 0.2)
        body = [float(v) for v in (rng.uniform(5, 60, 3) if rng.random() < 0.5 else palette[rng.integers(6)] * rng.uniform(0.3, 0.7))]
        light = rng.normal(size=3)
        light /= np.linalg.norm(light)
        polys = []
        outline = rounded_square(half, radius)
        square = rounded_square(0.5, 0.02, 2)
        for x in range(-1, 2):
            for y in range(-1, 2):
                for z in range(-1, 2):
                    cubie = np.array([x, y, z], float)
                    in_layer = turning and cubie[t_axis] == t_layer
                    M = R @ twist if in_layer else R
                    for axis in range(3):
                        for sign in (-1, 1):
                            exterior = cubie[axis] == sign
                            internal = turning and axis == t_axis and ((in_layer and cubie[axis] + sign != t_layer and abs(cubie[axis] + sign) <= 1) or (not in_layer and cubie[axis] + sign == t_layer))
                            if not exterior and not internal:
                                continue
                            n = np.zeros(3)
                            n[axis] = sign
                            a, b = [k for k in range(3) if k != axis]
                            normal = M @ n
                            face_center = M @ (cubie + 0.5 * n)
                            view = np.array([0, 0, distance]) + face_center
                            facing = -normal @ view / np.linalg.norm(view)
                            if facing <= 0:
                                continue

                            def project(points2d, centre=cubie + 0.5 * n):
                                pts = np.tile(centre, (len(points2d), 1))
                                pts[:, a] += points2d[:, 0]
                                pts[:, b] += points2d[:, 1]
                                cam = pts @ M.T + np.array([0, 0, distance])
                                return focal * cam[:, :2] / cam[:, 2:3] + center

                            depth = float(view @ view)
                            polys.append((depth + 1e-3, project(square), body, 0))
                            if exterior:
                                color = palette[rng.integers(6) if per_cell else face_color[axis * 2 + (sign > 0)]]
                                shade = 0.72 + 0.32 * max(0.0, float(normal @ light)) + rng.normal(0, 0.02)
                                if rng.random() < 0.07:
                                    color = color + (255 - color) * rng.uniform(0.2, 0.65)  # glare
                                corners = project(np.array([[0.0, 0.0], [half * 2, 0], [0, half * 2]]))
                                c = corners[0]
                                polys.append((depth, project(outline), np.clip(color * shade, 0, 255).tolist(), 1, c, corners[1] - c, corners[2] - c, facing))
        for _ in range(rng.integers(0, 3)):  # hands behind the cube
            start = (int(rng.integers(size)), int(rng.integers(size // 2, size + 40)))
            finger(img, ids, rng, start, (int(center[0]), int(center[1])), int(edge * rng.uniform(0.3, 0.7)))
        for poly in sorted(polys, key=lambda p: -p[0]):
            pts = np.round(poly[1] * 8).astype(np.int32)
            cv2.fillConvexPoly(img, pts, poly[2], cv2.LINE_AA, 3)
            ident = 0
            if poly[3]:
                ident = len(labels) + 1
                labels.append(poly[4:])
                if rng.random() < 0.04:  # centre-cap logo
                    cv2.circle(img, (int(poly[4][0]), int(poly[4][1])), int(edge / 22) + 1, [float(v) for v in rng.uniform(0, 255, 3)], -1, cv2.LINE_AA)
            cv2.fillConvexPoly(ids, pts, ident, cv2.LINE_8, 3)
        for _ in range(rng.integers(0, 5)):  # fingers in front
            angle = rng.uniform(0, 2 * np.pi)
            outer = center + np.array([np.cos(angle), np.sin(angle)]) * edge * rng.uniform(0.7, 1.4)
            inner = center + rng.normal(0, edge * 0.28, 2)
            finger(img, ids, rng, (int(outer[0]), int(outer[1])), (int(inner[0]), int(inner[1])), int(edge * rng.uniform(0.11, 0.26)))

    visible = []
    counts = np.bincount(ids.ravel(), minlength=len(labels) + 1)
    for index, (c, u, v, facing) in enumerate(labels, start=1):
        area = abs(u[0] * v[1] - u[1] * v[0])
        if facing < 0.3 or area < 60 or counts[index] < 0.6 * area:
            continue
        if not (2 <= c[0] < size - 2 and 2 <= c[1] < size - 2):
            continue
        visible.append((c[0], c[1], u[0], u[1], v[0], v[1]))

    if rng.random() < 0.35:  # motion blur
        k = int(rng.integers(3, 8))
        kernel = np.zeros((k, k), np.float32)
        kernel[k // 2] = 1.0 / k
        M = cv2.getRotationMatrix2D((k / 2 - 0.5, k / 2 - 0.5), float(rng.uniform(0, 180)), 1)
        kernel = cv2.warpAffine(kernel, M, (k, k))
        img = cv2.filter2D(img, -1, kernel / max(kernel.sum(), 1e-6))
    elif rng.random() < 0.4:
        img = cv2.GaussianBlur(img, (3, 3), float(rng.uniform(0.3, 1.2)))
    out = img.astype(np.float32) * rng.uniform(0.85, 1.15, 3) * rng.uniform(0.7, 1.2)
    out = 255 * np.power(np.clip(out / 255, 0, 1), rng.uniform(0.75, 1.3))
    out += rng.normal(0, rng.uniform(0, 7), out.shape)
    out = np.clip(out, 0, 255).astype(np.uint8)
    if rng.random() < 0.5:
        ok, enc = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(45, 95))])
        out = cv2.imdecode(enc, cv2.IMREAD_COLOR)  # channel order is preserved round-trip
    return out, np.array(visible, np.float32).reshape(-1, 6)
