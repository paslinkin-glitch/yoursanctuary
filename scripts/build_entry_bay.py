"""Build the entrance background for the sanctuary shell.

Source photograph (CC0, Wikimedia Commons):
  "Forested headland and small sea stack in fog, Indian Beach, Ecola State Park,
   Oregon" — public domain / CC0, via Wikimedia Commons.

The builder crops the photograph to a 1080x1920 frame, relights the fog with a
warm dawn gradient behind a low sun, warms the mist and the water so the frame
sits in the anthracite-champagne palette, shades the top and bottom for type,
adds vignette and fine grain, and writes `assets/entry-bay.jpg` (~285 KB).

Usage:
    python scripts/build_entry_bay.py
"""

import io
import json
import os
import sys
import urllib.parse
import urllib.request

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

UA = 'YoursanctuaryEntryBot/1.0 (https://yoursanctuary.ru; contact paslinkin@gmail.com)'
COMMONS_API = 'https://commons.wikimedia.org/w/api.php'
SOURCE_TITLE = 'File:Forested headland and small sea stack in fog, Indian Beach, Ecola State Park, Oregon.jpg'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'entry-bay.jpg')
W, H = 1080, 1920


SPEC = {
    'contrast': 1.06,
    'brightness': 0.95,
    'sky_top': (12, 10, 16),
    'sky_upper': (58, 35, 33),
    'sky_mid': (188, 111, 66),
    'sky_glow': (245, 184, 121),
    'sky_horizon': (250, 219, 181),
    'sky_blur': 10,
    'sun_x': 0.31,
    'sun_y': 0.52,
    'sun_r': 0.56,
    'sun_falloff': 2.0,
    'sun_strength': 0.44,
    'sun_colour': (255, 226, 180),
    'dark': 78,
    'bright': 158,
    'mask_from': 0.16,
    'mask_to': 0.66,
    'mask_power': 0.9,
    'w_upper': (198, 170, 152),
    'w_mid': (255, 226, 188),
    'w_low': (255, 246, 230),
    'w_deep': (208, 188, 178),
    'warmth': 0.60,
    'lift': (255, 212, 166),
    'lift_amount': 0.07,
    'column_width': 0.24,
    'column_strength': 0.16,
    'column_from': 0.58,
    'column_colour': (244, 208, 162),
    'water_from': 0.72,
    'water_shade': 0.44,
    'top_shade': 0.46,
    'top_shade_to': 0.38,
    'bottom_shade': 0.46,
    'bottom_shade_from': 0.76,
    'vignette': 0.66,
    'grain': 0.55,
}


def fetch(url, limit=14_000_000):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=240) as response:
        return response.read(limit)


def source_url():
    params = urllib.parse.urlencode({
        'action': 'query',
        'format': 'json',
        'titles': SOURCE_TITLE,
        'prop': 'imageinfo',
        'iiprop': 'url|size',
        'iiurlwidth': '2600',
    })
    data = json.loads(fetch(COMMONS_API + '?' + params).decode('utf-8'))
    page = next(iter(data['query']['pages'].values()))
    info = page['imageinfo'][0]
    return info.get('thumburl') or info['url']


def crop_916(img):
    src_w, src_h = img.size
    ratio = W / H
    if src_w / src_h > ratio:
        cw = int(round(src_h * ratio))
        ch = src_h
        left = max(0, (src_w - cw) // 2)
        top = 0
    else:
        cw = src_w
        ch = int(round(src_w / ratio))
        left = 0
        top = max(0, int((src_h - ch) * 0.5))
    return img.crop((left, top, left + cw, top + ch)).resize((W, H), Image.LANCZOS)


def lerp(a, b, k):
    return a + (b - a) * k


def smoothstep(edge0, edge1, x):
    if edge1 == edge0:
        return 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3 - 2 * t)


def gradient(stops):
    layer = Image.new('RGB', (W, H))
    draw = ImageDraw.Draw(layer)
    for y in range(H):
        t = y / (H - 1)
        colour = stops[-1][1]
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                k = (t - p0) / max(1e-6, (p1 - p0))
                colour = tuple(int(lerp(c0[j], c1[j], k)) for j in range(3))
                break
        draw.line([(0, y), (W, y)], fill=colour)
    return layer


def radial_glow(cx, cy, rx, ry, falloff, blur):
    glow = Image.new('L', (W, H), 0)
    draw = ImageDraw.Draw(glow)
    steps = 110
    for i in range(steps, 0, -1):
        k = i / steps
        draw.ellipse([cx - rx * k, cy - ry * k, cx + rx * k, cy + ry * k], fill=int(255 * (1 - k) ** falloff))
    return glow.filter(ImageFilter.GaussianBlur(blur))


def dawn_sky(spec):
    sky = gradient([
        (0.00, spec['sky_top']),
        (0.20, spec['sky_upper']),
        (0.38, spec['sky_mid']),
        (0.50, spec['sky_glow']),
        (0.60, spec['sky_horizon']),
        (1.00, spec['sky_horizon']),
    ])
    glow = radial_glow(W * spec['sun_x'], H * spec['sun_y'], W * spec['sun_r'], W * spec['sun_r'] * 0.60,
                       spec['sun_falloff'], 52).point(lambda v: int(v * spec['sun_strength']))
    sky = Image.composite(Image.new('RGB', (W, H), spec['sun_colour']), sky, glow)
    return sky.filter(ImageFilter.GaussianBlur(spec['sky_blur']))


def sky_mask(base, spec):
    lum = base.convert('L')
    bright = lum.point(lambda v: int(255 * smoothstep(spec['dark'], spec['bright'], v)))
    bright = bright.filter(ImageFilter.GaussianBlur(14))
    ramp = Image.new('L', (W, H), 0)
    draw = ImageDraw.Draw(ramp)
    for y in range(H):
        t = y / (H - 1)
        value = int(255 * (1 - smoothstep(spec['mask_from'], spec['mask_to'], t)) ** spec['mask_power'])
        draw.line([(0, y), (W, y)], fill=value)
    ramp = ramp.filter(ImageFilter.GaussianBlur(12))
    return ImageChops.multiply(bright, ramp)


def craft(base, spec):
    base = ImageEnhance.Contrast(base).enhance(spec['contrast'])
    base = ImageEnhance.Brightness(base).enhance(spec['brightness'])

    img = Image.composite(dawn_sky(spec), base, sky_mask(base, spec))

    warm = gradient([
        (0.00, spec['w_upper']),
        (0.42, spec['w_mid']),
        (0.62, spec['w_low']),
        (1.00, spec['w_deep']),
    ])
    img = Image.blend(img, ImageChops.multiply(img, warm), spec['warmth'])
    img = Image.blend(img, ImageChops.screen(img, Image.new('RGB', (W, H), spec['lift'])), spec['lift_amount'])

    column = Image.new('L', (W, H), 0)
    draw = ImageDraw.Draw(column)
    half = W * spec['column_width'] * 0.5
    start = int(H * spec['column_from'])
    for y in range(start, H):
        t = (y - start) / max(1.0, H - start)
        width = half * (1 + 1.9 * t)
        alpha = int(255 * spec['column_strength'] * (1 - t) ** 1.15)
        draw.line([(W * spec['sun_x'] - width, y), (W * spec['sun_x'] + width, y)], fill=alpha)
    column = column.filter(ImageFilter.GaussianBlur(34))
    img = Image.composite(Image.new('RGB', (W, H), spec['column_colour']), img, column)

    water = Image.new('L', (W, H), 0)
    draw = ImageDraw.Draw(water)
    for y in range(H):
        t = y / (H - 1)
        value = int(255 * smoothstep(spec['water_from'], 1.0, t) * spec['water_shade'])
        draw.line([(0, y), (W, y)], fill=value)
    img = Image.composite(Image.new('RGB', (W, H), (10, 10, 14)), img, water.filter(ImageFilter.GaussianBlur(60)))

    shade = Image.new('L', (W, H), 0)
    draw = ImageDraw.Draw(shade)
    for y in range(H):
        t = y / (H - 1)
        if t < spec['top_shade_to']:
            value = int(255 * spec['top_shade'] * (1 - t / spec['top_shade_to']) ** 1.35)
        elif t > spec['bottom_shade_from']:
            value = int(255 * spec['bottom_shade'] * ((t - spec['bottom_shade_from']) / (1 - spec['bottom_shade_from'])) ** 1.25)
        else:
            value = 0
        draw.line([(0, y), (W, y)], fill=value)
    img = Image.composite(Image.new('RGB', (W, H), (7, 7, 9)), img, shade.filter(ImageFilter.GaussianBlur(44)))

    vignette = Image.new('L', (W, H), 0)
    draw = ImageDraw.Draw(vignette)
    for i in range(70, 0, -1):
        k = i / 70
        draw.ellipse([W * 0.5 - W * 0.82 * k, H * 0.5 - H * 0.80 * k,
                      W * 0.5 + W * 0.82 * k, H * 0.5 + H * 0.80 * k],
                     fill=int(255 * (1 - k) ** 1.2 * spec['vignette']))
    img = Image.composite(Image.new('RGB', (W, H), (6, 6, 8)), img, vignette.filter(ImageFilter.GaussianBlur(140)))

    noise = Image.effect_noise((W, H), 14).convert('L')
    noise = noise.point(lambda v: 128 + int((v - 128) * spec['grain']))
    return ImageChops.add(img, Image.merge('RGB', (noise, noise, noise)), scale=1, offset=-128)


def encode(img, path, budget=290 * 1024):
    best = None
    for quality in (90, 86, 82, 78, 74, 70, 66, 62):
        buf = io.BytesIO()
        img.save(buf, 'JPEG', quality=quality, optimize=True, progressive=True, subsampling=2)
        payload = buf.getvalue()
        best = (len(payload), quality, payload)
        if len(payload) <= budget:
            break
    size, quality, payload = best
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as handle:
        handle.write(payload)
    return size, quality


def main():
    raw = fetch(source_url())
    base = Image.open(io.BytesIO(raw)).convert('RGB')
    frame = craft(crop_916(base), SPEC)
    size, quality = encode(frame, OUT)
    sys.stderr.write('%s -> %d bytes (q%d)\n' % (OUT, size, quality))


if __name__ == '__main__':
    main()
