"""Draw build/icon.png (512 px): a six-fold rosette on a dark tile."""

import math
from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 512
SCALE = 4  # draw large, then downsample for smooth edges
GOLD = (232, 199, 150, 255)
INDIGO = (70, 110, 170, 255)
RED = (190, 70, 58, 255)


def petal(cx, cy, angle, length, width):
    """Return a pointed-leaf polygon from (cx, cy) along angle."""
    points = []
    for i in range(41):
        t = i / 40
        r = length * t
        w = width * math.sin(math.pi * t)
        points.append((t, r, w))
    left = [(r, w) for _, r, w in points]
    right = [(r, -w) for _, r, w in reversed(points)]
    ca, sa = math.cos(angle), math.sin(angle)
    return [(cx + r * ca - w * sa, cy + r * sa + w * ca) for r, w in left + right]


def main():
    s = SIZE * SCALE
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.2, fill=(24, 25, 28, 255))
    c = s / 2
    for k in range(12):
        a = k * math.pi / 6 - math.pi / 2
        colour = INDIGO if k % 2 else RED
        d.polygon(petal(c, c, a + math.pi / 12, s * 0.36, s * 0.05), fill=colour)
    for k in range(6):
        a = k * math.pi / 3 - math.pi / 2
        d.polygon(petal(c, c, a, s * 0.42, s * 0.075), fill=GOLD)
    d.ellipse([c - s * 0.07, c - s * 0.07, c + s * 0.07, c + s * 0.07], fill=(24, 25, 28, 255))
    d.ellipse([c - s * 0.04, c - s * 0.04, c + s * 0.04, c + s * 0.04], fill=GOLD)
    out = Path(__file__).resolve().parent.parent / 'build' / 'icon.png'
    img.resize((SIZE, SIZE), Image.LANCZOS).save(out)
    print(out)


if __name__ == '__main__':
    main()
