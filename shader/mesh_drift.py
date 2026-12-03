# "Mesh drift" (21st.dev Shader Builder) ported from its WebGL1 fragment shader to numpy, with the
# recipe's uniforms. Herdr can't run shaders, so this renders frames: the window background, and the
# colours/paths kg-hero animates natively. Usage: mesh_drift.py out.png W H [seconds]
import sys, numpy as np
from PIL import Image

COLORS = np.array([(0.012, 0.110, 0.149), (0.106, 0.424, 0.659), (0.353, 0.824, 0.957), (0.918, 0.976, 1.000)])
SCALE, INTENSITY, CONTRAST, GRAIN, SEED = 1.20, 0.34, 0.93, 0.09, 1453.0

def centers(t):
    """Blob centres in shader space at shader time t (= seconds * 0.48)."""
    r = 0.45 + INTENSITY * 0.35
    return [(np.sin(t * (0.21 + i * 0.071) + i * 2.4 + SEED) * r, np.cos(t * (0.17 + i * 0.093) + i * 1.7) * r) for i in range(4)]

def render(w, h, seconds):
    t = seconds * 0.48
    y, x = np.mgrid[0:h, 0:w].astype(np.float64)
    fy = (h - 1 - y) + 0.5; fx = x + 0.5                     # gl_FragCoord: origin bottom-left
    m = min(w, h)
    px, py = (fx - 0.5 * w) / m * SCALE, (fy - 0.5 * h) / m * SCALE
    acc = np.broadcast_to(COLORS[0] * 0.15, (h, w, 3)).copy(); total = np.full((h, w), 0.15)
    for i, (cx, cy) in enumerate(centers(t)):
        wgt = np.exp(-((px - cx) ** 2 + (py - cy) ** 2) * 6.0)
        acc += COLORS[i] * wgt[..., None]; total += wgt
    col = acc / total[..., None]
    col = (col - 0.5) * CONTRAST + 0.5
    # grainHash (Dave Hoskins hash12) at gl_FragCoord + seed offset
    gx, gy = fx + SEED * 17.0, fy + SEED * 31.0
    p3 = np.stack([gx, gy, gx], -1) * 0.1031; p3 -= np.floor(p3)
    d = (p3 * (p3[..., [1, 2, 0]] + 33.33)).sum(-1, keepdims=True); p3 += d
    g = (p3[..., 0] + p3[..., 1]) * p3[..., 2]; g -= np.floor(g)
    col += (g - 0.5)[..., None] * GRAIN
    return (np.clip(col, 0, 1) * 255 + 0.5).astype(np.uint8)

def assets(folder, size=256):
    """kg-hero's layers: one soft field per colour (alpha = w/(0.15+w), the shader's blend for a lone
    field, w = exp(-6 d^2)), the base colour, and the shader's grain (it doesn't change over time)."""
    import json, os
    c = np.clip((COLORS - 0.5) * CONTRAST + 0.5, 0, 1)
    reach = 0.95                                    # field radius in shader units drawn into the image
    yy, xx = np.mgrid[0:size, 0:size]; d = (np.hypot(xx - size / 2 + .5, yy - size / 2 + .5) / (size / 2)) * reach
    w = np.exp(-6 * d * d); a = w / (0.15 + w) * (d < reach)
    for i in range(4):
        img = np.zeros((size, size, 4)); img[..., :3] = c[i]; img[..., 3] = a
        Image.fromarray((img * 255 + .5).astype(np.uint8), "RGBA").save(f"{folder}/field-{i}.png")
    gw, gh = 640, 320; gy, gx = np.mgrid[0:gh, 0:gw].astype(np.float64) + 0.5
    gx, gy = gx + SEED * 17.0, gy + SEED * 31.0
    p3 = np.stack([gx, gy, gx], -1) * 0.1031; p3 -= np.floor(p3)
    p3 += (p3 * (p3[..., [1, 2, 0]] + 33.33)).sum(-1, keepdims=True)
    g = (p3[..., 0] + p3[..., 1]) * p3[..., 2]; g -= np.floor(g); g = (g - 0.5) * GRAIN
    img = np.zeros((gh, gw, 4)); img[..., :3] = (g > 0)[..., None]; img[..., 3] = np.abs(g)
    Image.fromarray((img * 255 + .5).astype(np.uint8), "RGBA").save(f"{folder}/grain.png")
    json.dump({"base": "#%02x%02x%02x" % tuple((c[0] * 255 + .5).astype(int)), "reach": reach, "scale": SCALE,
               "radius": 0.45 + INTENSITY * 0.35,
               "x": [2 * np.pi / ((0.21 + i * 0.071) * 0.48) * 1000 for i in range(4)],
               "y": [2 * np.pi / ((0.17 + i * 0.093) * 0.48) * 1000 for i in range(4)]},
              open(f"{folder}/fields.json", "w"), indent=1)

if __name__ == "__main__" and sys.argv[1] == "assets":
    assets(sys.argv[2])
elif __name__ == "__main__":
    out, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    Image.fromarray(render(w, h, float(sys.argv[4]) if len(sys.argv) > 4 else 8.0)).save(out)
