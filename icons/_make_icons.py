"""
Generate cute pink icons (16/48/128) for the Rednote collector extension.
Run once with `python3 _make_icons.py` from the icons/ directory.
"""

import os
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def radial_gradient_circle(size, inner, outer):
    """Filled circle with a soft radial gradient from inner to outer color."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = img.load()
    cx = cy = size / 2
    r = size / 2
    for y in range(size):
        for x in range(size):
            dx = x - cx
            dy = y - cy
            d = (dx * dx + dy * dy) ** 0.5
            if d <= r:
                t = min(1.0, d / r)
                # Slight ease for nicer falloff
                t = t ** 0.85
                color = lerp(inner, outer, t) + (255,)
                px[x, y] = color
    return img


def draw_heart(size, color, scale=0.55):
    """Draw a simple heart centered on a transparent square."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    s = size * scale
    cx, cy = size / 2, size / 2 + s * 0.05
    # Two top circles
    r = s * 0.3
    left_c  = (cx - r * 0.7, cy - r * 0.55)
    right_c = (cx + r * 0.7, cy - r * 0.55)

    d.ellipse([left_c[0]  - r, left_c[1]  - r, left_c[0]  + r, left_c[1]  + r], fill=color)
    d.ellipse([right_c[0] - r, right_c[1] - r, right_c[0] + r, right_c[1] + r], fill=color)

    # Triangle at the bottom
    tip = (cx, cy + s * 0.65)
    left_p  = (cx - r * 1.55, cy - r * 0.15)
    right_p = (cx + r * 1.55, cy - r * 0.15)
    d.polygon([left_p, right_p, tip], fill=color)

    return img


def add_sparkle(img, x, y, r, color=(255, 255, 255, 230)):
    d = ImageDraw.Draw(img)
    d.ellipse([x - r, y - r, x + r, y + r], fill=color)


def make_icon(size):
    # Soft outer halo
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    # Outer light pink ring (subtle)
    ring = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    pad = max(1, size // 20)
    rd.ellipse([pad // 2, pad // 2, size - pad // 2, size - pad // 2],
               fill=(255, 220, 230, 255))
    canvas = Image.alpha_composite(canvas, ring)

    # Main gradient bubble
    bubble_size = size - pad * 2
    bubble = radial_gradient_circle(bubble_size,
                                    inner=(255, 150, 178),  # bright pink
                                    outer=(255, 46, 77))    # xiaohongshu red
    canvas.alpha_composite(bubble, dest=(pad, pad))

    # Inner highlight (top-left glossy)
    gloss = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gloss)
    gd.ellipse([size * 0.18, size * 0.12, size * 0.62, size * 0.46],
               fill=(255, 255, 255, 70))
    gloss = gloss.filter(ImageFilter.GaussianBlur(radius=max(1, size / 32)))
    canvas = Image.alpha_composite(canvas, gloss)

    # Heart
    heart = draw_heart(size, (255, 255, 255, 245), scale=0.55)
    canvas = Image.alpha_composite(canvas, heart)

    # Sparkles only on larger icons
    if size >= 48:
        add_sparkle(canvas, int(size * 0.78), int(size * 0.28), max(2, size // 32))
        add_sparkle(canvas, int(size * 0.22), int(size * 0.74), max(1, size // 48))

    return canvas


def main():
    for s in (16, 48, 128):
        img = make_icon(s)
        out = os.path.join(HERE, f"icon{s}.png")
        img.save(out, "PNG")
        print("wrote", out)


if __name__ == "__main__":
    main()
