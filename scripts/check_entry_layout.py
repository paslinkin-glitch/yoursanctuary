"""Check the v13 entrance geometry and render responsive proof frames.

The script reads the real values out of `style.css` (clamp/min/max typography,
hairline width, portal width, paddings), resolves them for every key viewport in
both languages, measures the strings with local TrueType stand-ins for the three
web fonts, and reports any horizontal overflow or vertical collision. With
`--render` it also paints proof frames of the entrance so the composition can be
reviewed without a browser.

    python scripts/check_entry_layout.py
    python scripts/check_entry_layout.py --render out-dir
"""

import io
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STYLE = os.path.join(ROOT, 'style.css')
APP = os.path.join(ROOT, 'app.js')
BACKGROUND = os.path.join(ROOT, 'assets', 'entry-bay.jpg')

VIEWPORTS = [
    (360, 640, 'small phone'),
    (375, 667, 'iPhone SE'),
    (390, 844, 'iPhone 14'),
    (430, 932, 'iPhone 14 Pro Max'),
    (768, 1024, 'tablet'),
    (1440, 900, 'desktop'),
]

FONT_FILES = {
    'serif': r'C:\Windows\Fonts\georgia.ttf',
    'sans': r'C:\Windows\Fonts\arial.ttf',
    'mono': r'C:\Windows\Fonts\consola.ttf',
}

# Georgia runs a touch wider than Cormorant Garamond, Consolas a touch narrower
# than JetBrains Mono; these factors keep the measurement on the safe side.
WIDTH_FACTOR = {'serif': 0.92, 'sans': 1.0, 'mono': 1.09}

SAFE_TOP = 0
SAFE_BOTTOM = 0


def css_block(selector):
    with io.open(STYLE, encoding='utf-8') as handle:
        css = handle.read()
    start = css.index(selector + ' {')
    end = css.index('}', start)
    return css[start:end]


def decl(selector, prop):
    block = css_block(selector)
    match = re.search(r'(?m)^\s*' + re.escape(prop) + r'\s*:\s*([^;]+);', block)
    return match.group(1).strip() if match else None


def media_block(query):
    with io.open(STYLE, encoding='utf-8') as handle:
        css = handle.read()
    start = css.index('@media ' + query + ' {')
    depth = 0
    for index in range(start, len(css)):
        if css[index] == '{':
            depth += 1
        elif css[index] == '}':
            depth -= 1
            if depth == 0:
                return css[start:index + 1]
    return ''


def resolve(value, viewport_w, viewport_h=0, root=16.0):
    """Resolve a CSS length expression (clamp/min/max/calc of rem, vw, vh, px)."""
    value = value.strip()

    def single(token):
        token = token.strip()
        if token.endswith('rem'):
            return float(token[:-3]) * root
        if token.endswith('em'):
            return float(token[:-2]) * root
        if token.endswith('vw'):
            return float(token[:-2]) * viewport_w / 100.0
        if token.endswith('vh'):
            return float(token[:-2]) * viewport_h / 100.0
        if token.endswith('dvh'):
            return float(token[:-3]) * viewport_h / 100.0
        if token.endswith('px'):
            return float(token[:-2])
        return float(token)

    clamp = re.match(r'clamp\((.+)\)$', value)
    if clamp:
        parts = [p for p in clamp.group(1).split(',')]
        low, pref, high = (single(p) for p in parts)
        return max(low, min(pref, high))

    minimum = re.match(r'min\((.+)\)$', value)
    if minimum:
        return min(single(p) for p in minimum.group(1).split(','))

    calc = re.match(r'calc\((.+)\)$', value)
    if calc:
        return sum(single(p) for p in re.split(r'(?=[+-])', calc.group(1)) if p.strip())

    return single(value)


def strings():
    with io.open(APP, encoding='utf-8') as handle:
        source = handle.read()
    en_start = source.index('en: {')
    ru_start = source.index('ru: {')
    end = source.index('  };', ru_start)
    packs = {}
    for name, chunk in (('en', source[en_start:ru_start]), ('ru', source[ru_start:end])):
        pack = {}
        for key in ('brand', 'subtitle', 'meta', 'prompt', 'swipe', 'archetype'):
            match = re.search(key + r":\s*'([^']*)'", chunk)
            pack[key] = match.group(1) if match else ''
        packs[name] = pack
    return packs


def font(kind, size):
    path = FONT_FILES[kind]
    return ImageFont.truetype(path, max(6, int(round(size))))


def text_width(draw, text, kind, size, letter_spacing):
    measured = draw.textlength(text, font=font(kind, size))
    return measured * WIDTH_FACTOR[kind] + letter_spacing * len(text)


def wrap_lines(draw, text, kind, size, letter_spacing, limit):
    """Greedy word wrapping; returns the list of rendered lines."""
    words = text.split(' ')
    lines = []
    current = ''
    for word in words:
        candidate = (current + ' ' + word).strip()
        if text_width(draw, candidate, kind, size, letter_spacing) <= limit or not current:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def layout(width, height, pack):
    def v(prop, selector):
        value = decl(selector, prop)
        return resolve(value, width, height) if value else 0.0

    pad_x = resolve('clamp(1rem, 5vw, 3rem)', width, height)
    pad_top = resolve('clamp(0.85rem, 2.4vh, 1.5rem)', width, height) + SAFE_TOP
    pad_bottom = resolve('clamp(0.7rem, 2vh, 1.2rem)', width, height) + SAFE_BOTTOM

    compact = height <= 640
    if compact:
        head_margin = resolve('clamp(1.35rem, 5.5vh, 2.5rem)', width, height)
    else:
        head_margin = v('margin-top', '.entry-head')

    title_size = v('font-size', '.entry-title')
    if width <= 359:
        title_size = 24.0
    title_ls = v('letter-spacing', '.entry-title')

    hair_w = v('width', '.entry-hairline')
    if compact:
        hair_top, hair_bottom = 8.8, 10.4
    else:
        hair_top, hair_bottom = 11.0, 14.5

    sub_size = v('font-size', '.entry-subtitle')
    sub_ls = v('letter-spacing', '.entry-subtitle')
    sub_lh = 1.45

    meta_size = v('font-size', '.entry-meta')
    meta_ls = v('letter-spacing', '.entry-meta')

    portal_w = resolve('clamp(4.35rem, 15vw, 5.2rem)', width, height) if compact else v('width', '.portal-btn')
    prompt_size = v('font-size', '.entry-prompt')
    prompt_ls = v('letter-spacing', '.entry-prompt')
    swipe_size = v('font-size', '.entry-swipe')
    swipe_ls = v('letter-spacing', '.entry-swipe')
    footer_size = v('font-size', '.entry-footer')
    footer_ls = v('letter-spacing', '.entry-footer')

    portal_gap = 8.8 if compact else resolve('clamp(0.7rem, 2.1vh, 1.05rem)', width, height)
    portal_margin_bottom = 8.0 if compact else v('margin-bottom', '.entry-portal')

    footer_text = pack['archetype'] + ' • 01 / 030'

    probe = ImageDraw.Draw(Image.new('RGB', (8, 8)))

    limits = {
        'title': min(width - 2 * pad_x, width),
        'subtitle': min(width * 0.9, width - 2 * pad_x),
        'meta': min(width * 0.92, width - 2 * pad_x),
        'prompt': min(width * 0.88, width - 2 * pad_x),
        'swipe': width - 2 * pad_x,
        'footer': min(width * 0.92, width - 2 * pad_x),
        'portal': width - 2 * pad_x,
    }

    widths = {
        'title': text_width(probe, pack['brand'], 'serif', title_size, title_ls),
        'subtitle': text_width(probe, pack['subtitle'], 'sans', sub_size, sub_ls),
        'meta': text_width(probe, pack['meta'], 'mono', meta_size, meta_ls),
        'prompt': text_width(probe, pack['prompt'], 'sans', prompt_size, prompt_ls),
        'swipe': text_width(probe, pack['swipe'], 'mono', swipe_size, swipe_ls),
        'footer': text_width(probe, footer_text, 'mono', footer_size, footer_ls),
        'portal': portal_w,
    }

    wrapped = {
        'subtitle': wrap_lines(probe, pack['subtitle'], 'sans', sub_size, sub_ls, limits['subtitle']),
        'meta': wrap_lines(probe, pack['meta'], 'mono', meta_size, meta_ls, limits['meta']),
        'prompt': wrap_lines(probe, pack['prompt'], 'sans', prompt_size, prompt_ls, limits['prompt']),
        'swipe': wrap_lines(probe, pack['swipe'], 'mono', swipe_size, swipe_ls, limits['swipe']),
        'footer': wrap_lines(probe, footer_text, 'mono', footer_size, footer_ls, limits['footer']),
    }

    head_h = (title_size * 1.08 + hair_top + 1 + hair_bottom
              + sub_size * sub_lh * len(wrapped['subtitle'])
              + 8 + meta_size * 1.6 * len(wrapped['meta']))
    portal_h = (portal_w + portal_gap * 3
                + prompt_size * 1.4 * len(wrapped['prompt'])
                + swipe_size * 1.4 * len(wrapped['swipe']))
    footer_h = footer_size * 1.6 * len(wrapped['footer'])

    stack = pad_top + head_margin + head_h + portal_h + portal_margin_bottom + footer_h + pad_bottom

    # A single unbreakable word wider than its box is the only horizontal fault.
    overflow = []
    for key, lines in wrapped.items():
        for line in lines:
            if line.strip() and text_width(probe, line, 'sans' if key in ('subtitle', 'prompt') else 'mono',
                                           {'subtitle': sub_size, 'prompt': prompt_size,
                                            'meta': meta_size, 'swipe': swipe_size,
                                            'footer': footer_size}[key],
                                           {'subtitle': sub_ls, 'prompt': prompt_ls,
                                            'meta': meta_ls, 'swipe': swipe_ls,
                                            'footer': footer_ls}[key]) > limits[key] + 0.5:
                overflow.append(key + ':' + line.strip())
    if widths['title'] > limits['title'] + 0.5:
        overflow.append('title')
    if widths['portal'] > limits['portal'] + 0.5:
        overflow.append('portal')

    return {
        'pad_x': pad_x,
        'pad_top': pad_top,
        'pad_bottom': pad_bottom,
        'head_margin': head_margin,
        'title_size': title_size,
        'title_ls': title_ls,
        'hair_w': hair_w,
        'sub_size': sub_size,
        'sub_ls': sub_ls,
        'sub_lh': sub_lh,
        'meta_size': meta_size,
        'meta_ls': meta_ls,
        'portal_w': portal_w,
        'portal_gap': portal_gap,
        'portal_margin_bottom': portal_margin_bottom,
        'prompt_size': prompt_size,
        'prompt_ls': prompt_ls,
        'swipe_size': swipe_size,
        'swipe_ls': swipe_ls,
        'footer_size': footer_size,
        'footer_ls': footer_ls,
        'widths': widths,
        'limits': limits,
        'wrapped': wrapped,
        'head_h': head_h,
        'portal_h': portal_h,
        'footer_h': footer_h,
        'stack': stack,
        'overflow': overflow,
        'prompt_lines': len(wrapped['prompt']),
        'sub_lines': len(wrapped['subtitle']),
    }


def report():
    packs = strings()
    failures = 0
    print('viewport        lang  title  prompt  sub  lines | stack  slack  notes')
    for width, height, name in VIEWPORTS:
        for lang in ('en', 'ru'):
            box = layout(width, height, packs[lang])
            fit = box['stack'] <= height
            slack = height - box['stack']
            bad = box['overflow'] or not fit or box['prompt_lines'] > 2
            if bad:
                failures += 1
            print('%-15s %-4s %5.0f %7.0f %4.0f %6d | %5.0f %6.0f  %s' % (
                '%dx%d' % (width, height), lang,
                box['widths']['title'], box['widths']['prompt'], box['widths']['subtitle'],
                box['prompt_lines'],
                box['stack'], slack,
                ('TIGHT ' if not fit else '') + ('OVERFLOW ' + ','.join(box['overflow']) if box['overflow'] else ''),
            ))
    print('')
    print('failures:', failures)
    return failures


def spaced(draw, text, cx, y, kind, size, letter_spacing, fill):
    face = font(kind, size)
    width = draw.textlength(text, font=face) + letter_spacing * (len(text) - 1)
    cursor = cx - width / 2.0
    for char in text:
        draw.text((cursor, y), char, font=face, fill=fill, anchor='ls')
        cursor += draw.textlength(char, font=face) + letter_spacing
    return width


def render(out_dir):
    packs = strings()
    os.makedirs(out_dir, exist_ok=True)
    background = Image.open(BACKGROUND).convert('RGB')
    for width, height, name in VIEWPORTS:
        for lang in ('en', 'ru'):
            scale = 2
            w, h = width * scale, height * scale
            canvas = Image.new('RGB', (w, h), (7, 7, 9))
            landscape = width >= 760 and width > height
            if landscape:
                # blurred cover backdrop, then the 9:16 frame centred on top
                ratio = max(w / background.width, h / background.height)
                back = background.resize((int(background.width * ratio) + 1, int(background.height * ratio) + 1), Image.LANCZOS)
                back = back.crop(((back.width - w) // 2, int((back.height - h) * 0.4),
                                  (back.width - w) // 2 + w, int((back.height - h) * 0.4) + h))
                back = back.filter(ImageFilter.GaussianBlur(28))
                back = Image.eval(back, lambda v: int(v * 0.34))
                canvas.paste(back, (0, 0))

                frame_h = int(h * 0.96)
                frame_w = int(frame_h * 9 / 16)
                frame = background.resize((frame_w, frame_h), Image.LANCZOS)
                layer = Image.new('L', (frame_w, frame_h), 255)
                fade = max(1, int(frame_w * 0.05))
                for x in range(fade):
                    value = int(255 * x / float(fade))
                    for yy in range(frame_h):
                        layer.putpixel((x, yy), value)
                        layer.putpixel((frame_w - 1 - x, yy), value)
                canvas.paste(frame, ((w - frame_w) // 2, (h - frame_h) // 2), layer)
            else:
                ratio = max(w / background.width, h / background.height)
                art = background.resize((int(background.width * ratio) + 1, int(background.height * ratio) + 1), Image.LANCZOS)
                left = (art.width - w) // 2
                top = int((art.height - h) * 0.44)
                canvas.paste(art.crop((left, top, left + w, top + h)), (0, 0))

            box = layout(width, height, packs[lang])
            draw = ImageDraw.Draw(canvas, 'RGBA')

            def s(value):
                return value * scale

            for y in range(h):
                t = y / float(h - 1)
                if t < 0.34:
                    a = 0.78 * (1 - t / 0.34) ** 1.35
                elif t > 0.52:
                    a = 0.88 * ((t - 0.52) / 0.48) ** 1.3
                else:
                    a = 0.0
                if a:
                    draw.line([(0, y), (w, y)], fill=(7, 7, 9, int(255 * a)))

            if width >= 760:
                # side vignettes keep the eye on the centred column
                for x in range(w):
                    u = x / float(w - 1)
                    if u < 0.36:
                        a = 0.9 * (1 - u / 0.36) ** 1.2
                    elif u > 0.64:
                        a = 0.9 * ((u - 0.64) / 0.36) ** 1.2
                    else:
                        a = 0.0
                    if a:
                        draw.line([(x, 0), (x, h)], fill=(7, 7, 9, int(255 * a)))

            cx = w / 2.0
            y = s(box['pad_top'] + box['head_margin'])

            spaced(draw, packs[lang]['brand'], cx, y + s(box['title_size'] * 0.86), 'serif',
                   s(box['title_size']), s(box['title_ls']), (245, 245, 240, 255))
            y += s(box['title_size'] * 1.08)

            draw.line([(cx - s(box['hair_w']) / 2, y + s(11.0)), (cx + s(box['hair_w']) / 2, y + s(11.0))],
                      fill=(245, 245, 240, 87), width=max(1, scale))
            y += s(11.0 + 1 + 14.5)

            for line in box['wrapped']['subtitle']:
                spaced(draw, line, cx, y + s(box['sub_size'] * 0.92), 'sans',
                       s(box['sub_size']), s(box['sub_ls']), (245, 245, 240, 237))
                y += s(box['sub_size'] * box['sub_lh'])
            y += s(8)
            for line in box['wrapped']['meta']:
                spaced(draw, line, cx, y + s(box['meta_size'] * 0.92), 'mono',
                       s(box['meta_size']), s(box['meta_ls']), (245, 245, 240, 158))
                y += s(box['meta_size'] * 1.6)

            footer_lines = box['wrapped']['footer']
            footer_top = h - s(box['pad_bottom']) - s(box['footer_size'] * 1.6 * len(footer_lines))
            portal_bottom = footer_top - s(box['portal_margin_bottom'])

            swipe_lines = box['wrapped']['swipe']
            swipe_h = s(box['swipe_size'] * 1.4) * len(swipe_lines)
            prompt_lines = box['wrapped']['prompt']
            prompt_h = s(box['prompt_size'] * 1.4) * len(prompt_lines)

            swipe_top = portal_bottom - swipe_h
            prompt_top = swipe_top - s(box['portal_gap']) - prompt_h
            btn_bottom = prompt_top - s(box['portal_gap'])
            btn_top = btn_bottom - s(box['portal_w'])
            btn_cx, btn_cy = cx, (btn_top + btn_bottom) / 2.0
            r = s(box['portal_w']) / 2.0 - s(1)

            draw.ellipse([btn_cx - r, btn_cy - r, btn_cx + r, btn_cy + r], outline=(245, 245, 240, 46), width=max(1, scale))
            import math
            for angle in (0, 90, 180, 270):
                ax = btn_cx + math.cos(math.radians(angle)) * r
                ay = btn_cy + math.sin(math.radians(angle)) * r
                bx = btn_cx + math.cos(math.radians(angle)) * (r - s(8))
                by = btn_cy + math.sin(math.radians(angle)) * (r - s(8))
                draw.line([(ax, ay), (bx, by)], fill=(245, 245, 240, 102), width=max(1, int(scale)))
            inner_r = r * 35.0 / 55.0
            draw.ellipse([btn_cx - inner_r, btn_cy - inner_r, btn_cx + inner_r, btn_cy + inner_r],
                         outline=(245, 245, 240, 133), width=max(1, int(scale)))
            draw.line([(btn_cx, btn_cy + s(box['portal_w']) * 0.14), (btn_cx, btn_cy - s(box['portal_w']) * 0.17)],
                      fill=(245, 245, 240, 235), width=max(2, int(scale * 1.4)))
            draw.line([(btn_cx - s(box['portal_w']) * 0.075, btn_cy - s(box['portal_w']) * 0.10),
                       (btn_cx, btn_cy - s(box['portal_w']) * 0.17),
                       (btn_cx + s(box['portal_w']) * 0.075, btn_cy - s(box['portal_w']) * 0.10)],
                      fill=(245, 245, 240, 235), width=max(2, int(scale * 1.4)))

            for line in prompt_lines:
                spaced(draw, line, cx, prompt_top + s(box['prompt_size'] * 1.2), 'sans',
                       s(box['prompt_size']), s(box['prompt_ls']), (245, 245, 240, 235))
                prompt_top += s(box['prompt_size'] * 1.4)
            for line in swipe_lines:
                spaced(draw, line, cx, swipe_top + s(box['swipe_size'] * 1.0), 'mono',
                       s(box['swipe_size']), s(box['swipe_ls']), (245, 245, 240, 158))
                swipe_top += s(box['swipe_size'] * 1.4)
            for line in footer_lines:
                spaced(draw, line, cx, footer_top + s(box['footer_size'] * 1.0), 'mono',
                       s(box['footer_size']), s(box['footer_ls']), (245, 245, 240, 148))
                footer_top += s(box['footer_size'] * 1.6)

            lang_size = s(resolve('clamp(0.56rem, 2.2vw, 0.68rem)', width, height))
            switch = 'EN / RU'
            face = font('mono', lang_size)
            sw = draw.textlength(switch, font=face) + s(3.4) * len(switch)
            draw.text((w - s(resolve('clamp(0.9rem, 4.6vw, 2.75rem)', width, height)) - sw,
                       s(resolve('clamp(0.75rem, 2.2vh, 1.25rem)', width, height)) + lang_size * 0.2),
                      switch, font=face, fill=(245, 245, 240, 166), anchor='la')

            frame = canvas.resize((width, height), Image.LANCZOS)
            path = os.path.join(out_dir, 'entry-v13-%dx%d-%s.png' % (width, height, lang))
            frame.save(path)
            print('rendered', path)


if __name__ == '__main__':
    failures = report()
    if '--render' in sys.argv:
        render(sys.argv[sys.argv.index('--render') + 1])
    sys.exit(1 if failures else 0)

