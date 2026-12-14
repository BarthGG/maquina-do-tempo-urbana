"""Gera os ícones do app (torre com telhado, desenho próprio). Uso: python tools/make_icons.py"""
import pathlib

from PIL import Image, ImageDraw

IMG = pathlib.Path(__file__).resolve().parent.parent / "img"
BROWN, CREAM, ROOF, DARK = "#8a4b1f", "#fbf6ea", "#e0a458", "#5c3012"

# coordenadas em uma grade de 100; o desenho fica dentro da área segura de ícone "maskable" (80%)
big = Image.new("RGB", (1024, 1024), BROWN)
d = ImageDraw.Draw(big)


def shape(kind, pts, fill):
    pts = [v * 10.24 for v in pts]
    getattr(d, kind)(pts, fill=fill)


shape("rectangle", [24, 54, 52, 74], CREAM)          # ala
shape("polygon", [22, 54, 27, 45, 52, 45, 52, 54], ROOF)
shape("rectangle", [52, 36, 70, 74], CREAM)          # torre
shape("polygon", [50, 36, 61, 21, 72, 36], ROOF)
shape("rectangle", [58, 43, 64, 52], DARK)           # sineira
for x in (29, 36, 43):                               # janelas
    shape("rectangle", [x, 60, x + 4, 68], DARK)
shape("rectangle", [20, 74, 76, 78], ROOF)           # chão

for size, name in ((512, "icon-512.png"), (192, "icon-192.png"), (180, "apple-touch-icon.png")):
    big.resize((size, size), Image.LANCZOS).save(IMG / name, optimize=True)
    print(name)
