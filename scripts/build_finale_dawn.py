"""Build the bright dawn background for the finale screen.

The frame is painted procedurally with Pillow: a pale foggy sunrise over a
forest lake, `#EAE7E0` at the top and bottom so the graphite typography stays
crisp, soft fir silhouettes in the haze across the centre. The result is
`assets/finale-dawn.jpg` (1080x1920, ~200 KB).

Usage:
    python scripts/build_finale_dawn.py
"""

import os

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'finale-dawn.jpg')
W, H = 1080, 1920

PAPER = (234, 231, 224)
SKY_TOP = (244, 241, 234)
SKY_LOW = (230, 225, 215)
WATER_TOP = (219, 220, 211)
WATER_LOW = (236, 233, 226)
HORIZON = 0.573
FAR = (176, 184, 174)
MID = (128, 140, 131)
NEAR = (92, 105, 97)


def vertical_gradient(size, top, bottom, start=0.0, end=1.0):
    width, height = size
    layer = Image.new('RGB', size, top)
    draw = ImageDraw.Draw(layer)
    y0 = int(height * start)
    y1 = max(y0 + 1, int(height * end))
    span = float(y1 - y0 - 1) or 1.0
    for y in range(y0, y1):
        t = (y - y0) / span
        colour = tuple(int(round(top[i] + (bottom[i] - top[i]) * t)) for i in range(3))
        draw.line([(0, y), (width, y)], fill=colour)
    return layer


def soft_glow(size, centre, radius, colour, strength):
    width, height = size
    small = Image.new('L', (width // 8, height // 8), 0)
    draw = ImageDraw.Draw(small)
    cx, cy = centre[0] / 8.0, centre[1] / 8.0
    r = radius / 8.0
    steps = 36
    for step in range(steps, 0, -1):
        ratio = step / float(steps)
        value = int(255 * strength * (1.0 - ratio) ** 1.8)
        draw.ellipse(
            [cx - r * ratio, cy - r * ratio, cx + r * ratio, cy + r * ratio],
            fill=value,
        )
    small = small.filter(ImageFilter.GaussianBlur(10))
    small = small.resize(size, Image.LANCZOS)
    tint = Image.new('RGB', size, colour)
    return tint, small


def fir(layer, cx, base_y, height, half_width, colour, alpha=255):
    draw = ImageDraw.Draw(layer)
    fill = colour + (alpha,)
    trunk = max(2, int(half_width * 0.10))
    draw.rectangle([cx - trunk, base_y - height * 0.16, cx + trunk, base_y], fill=fill)
    layers = 7
    for index in range(layers):
        t = index / float(layers - 1)
        layer_base = base_y - height * (0.12 + 0.80 * t)
        layer_half = half_width * (0.20 + 0.80 * t)
        top = layer_base - height * 0.34
        draw.polygon(
            [(cx, top), (cx - layer_half, layer_base), (cx + layer_half, layer_base)],
            fill=fill,
        )


def ridge(layer, y, amp, colour, alpha, step=46, phase=0.0):
    draw = ImageDraw.Draw(layer)
    points = [(0, y)]
    x = 0
    index = 0
    while x <= W:
        wave = ((index * 37 + int(phase)) % 11) / 10.0
        points.append((x, y - amp * (0.35 + 0.65 * wave)))
        x += step
        index += 1
    points.append((W, y))
    points.append((W, H))
    points.append((0, H))
    draw.polygon(points, fill=colour + (alpha,))


def build():
    canvas = vertical_gradient((W, H), SKY_TOP, SKY_LOW, 0.0, HORIZON)

    # Warm sun haze above the tree line.
    tint, mask = soft_glow((W, H), (W * 0.63, H * 0.40), W * 0.58, (255, 246, 226), 0.95)
    canvas = Image.composite(Image.blend(canvas, tint, 0.55), canvas, mask)

    # Water below the horizon.
    water = vertical_gradient((W, H), WATER_TOP, WATER_LOW, HORIZON, 1.0)
    canvas.paste(water, (0, int(H * HORIZON)))

    far = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ridge(far, int(H * 0.565), H * 0.030, FAR, 92)
    for cx, height, width in (
        (0.08, 0.085, 0.045), (0.16, 0.105, 0.052), (0.24, 0.072, 0.040),
        (0.33, 0.095, 0.048), (0.78, 0.090, 0.046), (0.87, 0.110, 0.055),
        (0.94, 0.075, 0.042),
    ):
        fir(far, W * cx, H * HORIZON + H * 0.004, H * height, W * width, FAR, 105)
    far = far.filter(ImageFilter.GaussianBlur(5.5))
    canvas = Image.alpha_composite(canvas.convert('RGBA'), far)

    mid = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ridge(mid, int(H * 0.585), H * 0.020, MID, 74)
    for cx, height, width in (
        (0.36, 0.125, 0.060), (0.44, 0.160, 0.070), (0.52, 0.118, 0.055),
        (0.60, 0.148, 0.064), (0.68, 0.104, 0.050), (0.73, 0.088, 0.043),
    ):
        fir(mid, W * cx, H * HORIZON + H * 0.010, H * height, W * width, MID, 92)
    mid = mid.filter(ImageFilter.GaussianBlur(3.2))
    canvas = Image.alpha_composite(canvas, mid)

    # The single near spruce beside the still water, with its reflection.
    near = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    fir(near, W * 0.635, H * HORIZON + H * 0.020, H * 0.300, W * 0.082, NEAR, 218)
    fir(near, W * 0.595, H * HORIZON + H * 0.016, H * 0.205, W * 0.055, NEAR, 180)
    near = near.filter(ImageFilter.GaussianBlur(1.1))

    left = int(W * 0.50)
    right = int(W * 0.77)
    top = int(H * 0.30)
    shore = int(H * HORIZON + H * 0.022)
    crop = near.crop((left, top, right, shore))
    mirror = ImageOps.flip(crop).filter(ImageFilter.GaussianBlur(6.0))
    alpha = mirror.split()[3].point(lambda value: int(value * 0.22))
    mirror.putalpha(alpha)
    mirror_layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    mirror_layer.paste(mirror, (left, shore))
    canvas = Image.alpha_composite(canvas, mirror_layer)
    canvas = Image.alpha_composite(canvas, near)

    # Still-water ripples and the pale sun path.
    water_draw = ImageDraw.Draw(canvas, 'RGBA')
    for index in range(26):
        t = index / 25.0
        y = H * HORIZON + H * 0.012 + t * H * 0.40
        half = W * (0.05 + 0.30 * t)
        alpha = int(26 * (1.0 - 0.55 * t))
        water_draw.line(
            [(W * 0.62 - half, y), (W * 0.62 + half, y)],
            fill=(255, 252, 244, alpha),
            width=max(1, int(2 + t * 4)),
        )
    for index in range(34):
        t = index / 33.0
        y = H * HORIZON + H * 0.008 + t * H * 0.40
        span = W * (0.18 + 0.55 * t)
        alpha = int(24 * (1.0 - 0.4 * t))
        water_draw.arc(
            [W * 0.50 - span, y - H * 0.006, W * 0.50 + span, y + H * 0.006],
            185,
            355,
            fill=(168, 176, 167, alpha),
            width=2,
        )

    # Low fog drifting across the tree line.
    fog = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    fog_draw = ImageDraw.Draw(fog)
    for cx, cy, rx, ry, alpha in (
        (0.30, 0.585, 0.38, 0.045, 118),
        (0.64, 0.605, 0.42, 0.040, 108),
        (0.50, 0.545, 0.34, 0.030, 84),
        (0.82, 0.565, 0.24, 0.032, 82),
        (0.16, 0.545, 0.22, 0.028, 74),
    ):
        fog_draw.ellipse(
            [W * (cx - rx), H * (cy - ry), W * (cx + rx), H * (cy + ry)],
            fill=(248, 246, 239, alpha),
        )
    fog = fog.filter(ImageFilter.GaussianBlur(34))
    canvas = Image.alpha_composite(canvas, fog)

    # A whisper of grain so the paper does not look synthetic.
    canvas = canvas.convert('RGB')
    noise = Image.effect_noise((W, H), 12).convert('L')
    noise = noise.filter(ImageFilter.GaussianBlur(0.5))
    grain = Image.merge('RGB', (noise, noise, noise))
    canvas = ImageChops.blend(canvas, grain, 0.06)

    # Keep the top and bottom typography zones exact #EAE7E0 paper.
    top_mask = Image.new('L', (W, H), 0)
    top_draw = ImageDraw.Draw(top_mask)
    for y in range(0, int(H * 0.30)):
        if y < int(H * 0.20):
            value = 255
        else:
            value = int(255 * (1.0 - (y - H * 0.20) / (H * 0.10)))
        top_draw.line([(0, y), (W, y)], fill=max(0, min(255, value)))
    bottom_mask = Image.new('L', (W, H), 0)
    bottom_draw = ImageDraw.Draw(bottom_mask)
    for y in range(int(H * 0.72), H):
        if y > int(H * 0.82):
            value = 255
        else:
            value = int(255 * ((y - H * 0.72) / (H * 0.10)))
        bottom_draw.line([(0, y), (W, y)], fill=max(0, min(255, value)))
    paper = Image.new('RGB', (W, H), PAPER)
    canvas = Image.composite(paper, canvas, top_mask.filter(ImageFilter.GaussianBlur(14)))
    canvas = Image.composite(paper, canvas, bottom_mask.filter(ImageFilter.GaussianBlur(14)))

    return canvas


def save(canvas):
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    for quality, subsampling in ((96, 0), (95, 0), (94, 0), (93, 0), (92, 0), (95, 2), (93, 2)):
        canvas.save(OUT, 'JPEG', quality=quality, optimize=True, progressive=True, subsampling=subsampling)
        size = os.path.getsize(OUT)
        print('quality %d / subsampling %d -> %d KB' % (quality, subsampling, size // 1024))
        if 150000 <= size <= 240000:
            break


if __name__ == '__main__':
    save(build())
    print('wrote', OUT)
