"""Parques, a Praça da Sé e os Palacetes Prates, traçados à mão sobre o mapa SARA 1930: data/areas-1930.geojson.

Os pontos são pixels de recortes de img/sara-1930.jpg. Traçado do Claude, sem revisão humana (selo Inferido).
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SIZE = (4096, 3437)                      # tamanho de img/sara-1930.jpg (tools/cache_maps.py)
PARK = (1339, 1288, 2)                   # recorte do Anhangabaú: origem e ampliação
SOUTH = (1339, 1718, 1)                  # recorte da Sé

AREAS = [
    ("parque", "Jardim da Praça Ramos de Azevedo", PARK,
     [(290,520),(340,470),(360,380),(440,290),(520,300),(470,255),(540,280),(650,380),(700,390),(620,480),(500,600),(430,640),(330,590)]),
    ("parque", "Parque do Anhangabaú", PARK, [(520,660),(700,440),(770,480),(720,560),(600,690),(560,700)]),
    ("parque", "Parque do Anhangabaú", PARK,
     [(750,600),(830,510),(900,500),(760,690),(730,800),(780,920),(830,970),(800,1030),(720,960),(620,890),(650,780),(700,680)]),
    ("parque", "Parque do Anhangabaú", PARK,
     [(250,1220),(340,1120),(440,940),(520,800),(600,720),(660,720),(600,860),(700,940),(760,1010),(640,1060),(520,1150),(330,1290)]),
    ("praca", "Praça da Sé", SOUTH, [(890,380),(960,360),(990,390),(860,820),(790,840),(780,760),(860,420)]),
    ("palacete", "Palacete Prates (Prefeitura)", PARK, [(915,590),(985,525),(1065,555),(985,700),(920,670)]),
    ("palacete", "Palacete Prates", PARK, [(770,880),(780,830),(850,765),(920,780),(855,940),(790,920)]),
]

def lonlat(point, crop):
    ox, oy, zoom = crop
    x, y = ox + point[0] / zoom, oy + point[1] / zoom
    return [round(-46.648 + x * 0.026 / SIZE[0], 7), round(-23.537 - y * 0.020 / SIZE[1], 7)]

features = []
for i, (kind, name, crop, points) in enumerate(AREAS):
    ring = [lonlat(p, crop) for p in points]
    features.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring + ring[:1]]},
                     "properties": {"id": f"area-{i}", "kind": kind, "name": name}})
assert all(-46.648 < x < -46.622 and -23.557 < y < -23.537 for f in features for x, y in f["geometry"]["coordinates"][0])
(ROOT / "data" / "areas-1930.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False), encoding="utf-8")

if len(sys.argv) > 1:   # conferência: desenha os polígonos sobre o mapa
    image = Image.open(ROOT / "img" / "sara-1930.jpg").convert("RGB")
    draw = ImageDraw.Draw(image)
    for f in features:
        pts = [((x + 46.648) / 0.026 * SIZE[0], (-23.537 - y) / 0.020 * SIZE[1]) for x, y in f["geometry"]["coordinates"][0]]
        draw.line(pts, fill=(0, 0, 255), width=4)
    image.crop((1339, 1288, 2400, 2500)).save(sys.argv[1])
