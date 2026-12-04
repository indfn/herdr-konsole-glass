# "Fluted Glass" (21st.dev Shader Builder, adapted from Paper Shaders, Apache-2.0) ported from its
# WebGL1 fragment shader to numpy, with the recipe's uniforms. Herdr can't run shaders, so this renders
# a frame for the window background, blurred: Herdr can't blur what's behind its panels, so the picture
# comes frosted (the grain goes on after, sharp). float32 throughout, as the GPU computes it (the hashes
# depend on it). Usage: fluted_glass.py out.png W H [seconds] [blur: a share of the shorter side, 0.006]
import sys, numpy as np
from PIL import Image, ImageFilter

f32 = np.float32
COLORS = np.array([(0.00784, 0.00392, 0.03922), (0.01569, 0.01961, 0.18039),
                   (0.23922, 0.17255, 0.55294), (0.56863, 0.41961, 0.74902)], f32)
SCALE, INTENSITY, PARAM_A, WARP, DETAIL = 1.92, 0.86, 0.32, 0.084, 2.624
CONTRAST, GRAIN, SEED, ROTATE, TIME_SCALE = 1.005, 0.095, 6139.0, 1.9373, 1.316

fract = lambda v: v - np.floor(v)
smooth01 = lambda v: v * v * (3 - 2 * v)

def hash21(x, y):
    x, y = fract(x * f32(234.34)), fract(y * f32(435.345))
    d = x * (x + f32(34.23)) + y * (y + f32(34.23))
    return fract((x + d) * (y + d))

def noise(x, y):
    ix, iy, fx, fy = np.floor(x), np.floor(y), fract(x), fract(y)
    ux, uy = smooth01(fx), smooth01(fy)
    a, b = hash21(ix, iy), hash21(ix + 1, iy)
    c, d = hash21(ix, iy + 1), hash21(ix + 1, iy + 1)
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy

def fbm(x, y):
    v, a = np.zeros_like(x), f32(0.5)
    for _ in range(5):
        v += a * noise(x, y)
        x, y, a = x * f32(2.03) + f32(17.0), y * f32(2.03) + f32(9.2), a * f32(0.5)
    return v

def palette(x):
    f = np.clip(x, 0, 1) * (len(COLORS) - 1)
    col = np.broadcast_to(COLORS[0], x.shape + (3,)).copy()
    for i in range(len(COLORS) - 1):
        t = smooth01(np.clip(f - i, 0, 1))[..., None]
        col += (COLORS[i + 1] - col) * t
    return col

def grain_hash(x, y):
    p = fract(np.stack([x, y, x], -1) * f32(0.1031))
    p += (p * (p[..., [1, 2, 0]] + f32(33.33))).sum(-1, keepdims=True)
    return fract((p[..., 0] + p[..., 1]) * p[..., 2])

def render(w, h, seconds, blur=0.006):
    t = f32(seconds * TIME_SCALE)
    y, x = np.mgrid[0:h, 0:w].astype(f32)
    fy, fx = (h - 1 - y) + f32(0.5), x + f32(0.5)               # gl_FragCoord: origin bottom-left
    m = f32(min(w, h))
    px, py = (fx - f32(0.5 * w)) / m * f32(SCALE), (fy - f32(0.5 * h)) / m * f32(SCALE)
    cr, sr = f32(np.cos(ROTATE)), f32(np.sin(ROTATE))
    px, py = cr * px + sr * py, -sr * px + cr * py                # mat2(cr, -sr, sr, cr) * p
    wx, wy = fbm(px * f32(DETAIL) + f32(SEED), py * f32(DETAIL) + f32(SEED)), fbm(px * f32(DETAIL) + f32(5.2), py * f32(DETAIL) + f32(1.3))
    px, py = px + f32(WARP) * (wx - f32(0.5)), py + f32(WARP) * (wy - f32(0.5))
    # shade()
    flutes = f32(42.0 + (7.0 - 42.0) * PARAM_A)
    cell = fract((px + 1) * flutes) - f32(0.5)
    prism = np.sin(cell * f32(np.pi)) * f32(0.03 + INTENSITY * 0.2)
    sx, sy = px + prism, py + np.sin(px * flutes + t * f32(0.2)) * prism * f32(0.35)
    field = fbm(sx * f32(2.2) + t * f32(0.035) + f32(SEED), sy * f32(2.2) - t * f32(0.025) + f32(SEED))
    field += f32(0.24) * np.sin(sy * 3 + sx * f32(1.3))
    highlight = np.power(1 - np.abs(cell) * 2, f32(12.0 + (2.0 - 12.0) * INTENSITY))
    s = np.clip((np.abs(cell) - f32(0.18)) / f32(0.32), 0, 1); shadow = smooth01(s)
    col = palette(np.clip(field + highlight * f32(0.3), 0, 1)) * (f32(0.72) + highlight * f32(0.42) - shadow * f32(0.12))[..., None]
    col = (col - f32(0.5)) * f32(CONTRAST) + f32(0.5)
    if blur > 0:
        r = blur * min(w, h); pad = int(3 * r) + 1               # mirrored margin, so the edges blur like the rest
        big = np.pad((np.clip(col, 0, 1) * 255 + 0.5).astype(np.uint8), ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
        col = np.asarray(Image.fromarray(big).filter(ImageFilter.GaussianBlur(r)))[pad:-pad, pad:-pad].astype(f32) / f32(255)
    col += ((grain_hash(fx + f32(SEED * 17), fy + f32(SEED * 31)) - f32(0.5)) * f32(GRAIN))[..., None]
    return (np.clip(col, 0, 1) * 255 + 0.5).astype(np.uint8)

if __name__ == "__main__":
    out, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    a = sys.argv[4:]
    Image.fromarray(render(w, h, float(a[0]) if a else 8.0, float(a[1]) if len(a) > 1 else 0.006)).save(out)
