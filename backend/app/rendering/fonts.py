from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

FONTS_DIR = Path(__file__).resolve().parents[2] / "fonts"

FONT_REGULAR = "Main"
FONT_BOLD = "Main-Bold"

# Noto Sans covers Kazakh Cyrillic (қ ң ұ ү ө і ғ һ ә) and the tenge sign ₸.
FONT_FILES = {
    FONT_REGULAR: FONTS_DIR / "NotoSans-Regular.ttf",
    FONT_BOLD: FONTS_DIR / "NotoSans-Bold.ttf",
}

# Cap height of Noto Sans as a fraction of font size; used to centre text in its line box.
CAP_HEIGHT = 0.714


def register_fonts() -> None:
    registered = set(pdfmetrics.getRegisteredFontNames())
    for name, path in FONT_FILES.items():
        if name not in registered:
            pdfmetrics.registerFont(TTFont(name, str(path)))
