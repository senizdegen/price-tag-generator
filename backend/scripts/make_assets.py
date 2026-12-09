"""Generates the simple PNG icons used by the sample templates (dev-only, needs Pillow).

Run: uv run python scripts/make_assets.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "seed_data" / "assets"
SIZE = 256
PURPLE = "#882FCE"
PINK = "#ED1361"


def canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    return image, ImageDraw.Draw(image)


def phone() -> Image.Image:
    image, draw = canvas()
    # Handset: a thick arc with rounded ends, then rotated into the classic pose.
    box = (40, 40, 216, 216)
    draw.arc(box, start=100, end=260, fill=PURPLE, width=46)
    for cx, cy in ((112, 214), (112, 42)):
        draw.ellipse((cx - 40, cy - 26, cx + 40, cy + 26), fill=PURPLE)
    return image.rotate(-45, resample=Image.Resampling.BICUBIC)


def globe() -> Image.Image:
    image, draw = canvas()
    width = 14
    draw.ellipse((18, 18, 238, 238), outline=PURPLE, width=width)
    draw.ellipse((78, 18, 178, 238), outline=PURPLE, width=width)
    draw.line((18, 128, 238, 128), fill=PURPLE, width=width)
    draw.arc((18, -60, 238, 110), start=40, end=140, fill=PURPLE, width=width)
    draw.arc((18, 146, 238, 316), start=220, end=320, fill=PURPLE, width=width)
    return image


def trade_in() -> Image.Image:
    image, draw = canvas()
    draw.ellipse((0, 0, 255, 255), fill=PINK)
    draw.arc((60, 60, 196, 196), start=30, end=330, fill="white", width=26)
    draw.polygon([(188, 70), (214, 128), (152, 116)], fill="white")
    return image


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, build in {"icon-phone": phone, "icon-globe": globe, "icon-tradein": trade_in}.items():
        build().resize((96, 96), Image.Resampling.LANCZOS).save(OUT / f"{name}.png", optimize=True)
        print("wrote", name)


if __name__ == "__main__":
    main()
