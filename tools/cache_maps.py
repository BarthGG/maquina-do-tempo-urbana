"""Salva o SARA 1930 e a planta de 1868 como imagens do próprio site (ambos CC BY-SA 4.0).

Assim o app não depende dos servidores da Prefeitura e do Pauliceia.
Uso: python tools/cache_maps.py
"""
import io
import math
import pathlib
import urllib.request

from PIL import Image

# ~2,6 x 2,2 km em volta do Triângulo; app.js usa os mesmos limites (MAP_IMAGE_BOUNDS)
BBOX = (-46.6480, -23.5570, -46.6220, -23.5370)
WIDTH = 4096  # maior textura segura em celular
R = 6378137.0
MAPS = {
    "sara-1930.jpg": "https://raster.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wms?layers=SaraBrasil_1930",
    "planta-1868.jpg": "https://pauliceia.unifesp.br/geoserver/wms?layers=pauliceia:1868",
}


def to_merc(lon, lat):
    return math.radians(lon) * R, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R


x1, y1 = to_merc(*BBOX[:2])
x2, y2 = to_merc(*BBOX[2:])
height = round(WIDTH * (y2 - y1) / (x2 - x1))
for name, base in MAPS.items():
    url = (f"{base}&service=WMS&version=1.1.1&request=GetMap&styles=&srs=EPSG:3857&format=image/png"
           f"&bbox={x1},{y1},{x2},{y2}&width={WIDTH}&height={height}")
    req = urllib.request.Request(url, headers={"User-Agent": "AureenOdysseyPrototype/0.1"})
    with urllib.request.urlopen(req, timeout=300) as resp:
        image = Image.open(io.BytesIO(resp.read())).convert("RGB")
    assert image.size == (WIDTH, height) and len(set(image.resize((64, 64)).getdata())) > 100, name + ": imagem vazia"
    out = pathlib.Path(__file__).resolve().parent.parent / "img" / name
    image.save(out, quality=78, optimize=True, progressive=True)
    print(name, image.size, out.stat().st_size // 1024, "KB")
