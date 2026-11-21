from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
BUILD.mkdir(parents=True, exist_ok=True)

SIZE = 1024
SS = 2
W = SIZE * SS


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def vertical_gradient(top: tuple[int, int, int], bottom: tuple[int, int, int], size: int) -> Image.Image:
    image = Image.new("RGB", (1, size))
    for y in range(size):
        t = y / max(1, size - 1)
        image.putpixel(
            (0, y),
            (
                round(top[0] + (bottom[0] - top[0]) * t),
                round(top[1] + (bottom[1] - top[1]) * t),
                round(top[2] + (bottom[2] - top[2]) * t),
            ),
        )
    return image.resize((size, size))


# Canvas at 2x for crisp downsampling.
canvas = Image.new("RGBA", (W, W), (0, 0, 0, 0))
margin = 54 * SS
radius = 232 * SS
bg = vertical_gradient((69, 101, 76), (47, 73, 55), W - margin * 2)
mask = rounded_mask(W - margin * 2, radius)
canvas.paste(bg, (margin, margin), mask)

# Subtle inner vignette to keep the tile from looking flat.
shade = Image.new("RGBA", (W, W), (0, 0, 0, 0))
shade_draw = ImageDraw.Draw(shade)
shade_draw.rounded_rectangle(
    (margin, margin, W - margin, W - margin),
    radius=radius,
    outline=(255, 255, 255, 40),
    width=3 * SS,
)
canvas = Image.alpha_composite(canvas, shade)

draw = ImageDraw.Draw(canvas)
cream = (247, 245, 234, 255)
cream_soft = (247, 245, 234, 205)
brass = (211, 164, 92, 255)

bar_x = 236 * SS
bar_h = 74 * SS
bar_radius = bar_h // 2
bars = [
    (300 * SS, 476 * SS),
    (443 * SS, 376 * SS),
    (586 * SS, 276 * SS),
]
for y, width in bars:
    draw.rounded_rectangle(
        (bar_x, y, bar_x + width, y + bar_h),
        radius=bar_radius,
        fill=cream,
    )

# The brass dot is the small, ownable detail: a pin above the stack.
dot_r = 38 * SS
dot_cx = 748 * SS
dot_cy = 300 * SS
draw.ellipse(
    (dot_cx - dot_r, dot_cy - dot_r, dot_cx + dot_r, dot_cy + dot_r),
    fill=brass,
)

# Faint baseline shadow under the stack is intentionally omitted: at 16px it
# reads as a second, muddy bar. Keep the mark to three clean strokes and a dot.

# Downsample with Lanczos.
icon = canvas.resize((SIZE, SIZE), Image.LANCZOS)
icon.save(BUILD / "icon.png")

sizes = [16, 24, 32, 48, 64, 128, 256]
frames = [icon.resize((s, s), Image.LANCZOS) for s in sizes]
frames[-1].save(
    BUILD / "icon.ico",
    format="ICO",
    sizes=[(s, s) for s in sizes],
    append_images=frames[:-1],
)
print(f"wrote {BUILD / 'icon.png'} and {BUILD / 'icon.ico'}")
