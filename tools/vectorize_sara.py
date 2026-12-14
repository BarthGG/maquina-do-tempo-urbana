"""SARA Brasil 1930 (WMS GeoSampa) -> data/sara-1930.geojson (quarteirões/lotes por cor).

shortcut: segmentação por cor, sem revisão humana; rótulos e dobras do papel deformam contornos.
Revisar no QGIS (ou redesenhar à mão) antes de tratar um contorno como fato.
"""
import io, json, math, pathlib, sys, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BBOX = (-46.6390, -23.5515, -46.6300, -23.5425)  # Triângulo Histórico, ~920 x 1000 m
SIZE = 3600  # mantém ~0,26 m por pixel
R = 6378137.0

# Quadra do Pátio traçada à mão sobre um recorte de 1400x1442 px do SARA (rótulos do mapa escondem parte dos contornos).
HAND_BBOX, HAND_SIZE = (-46.6337, -23.5489, -46.6319, -23.5472), (1400, 1442)
HAND_AREA = (420, 320, 1330, 1320)  # nesta janela os polígonos automáticos são descartados
HAND = [
    ("Palácio do Governo", [(565, 380), (670, 400), (675, 460), (840, 465), (830, 505), (760, 525), (735, 600), (755, 655),
                            (795, 665), (805, 685), (900, 652), (905, 680), (830, 725), (760, 745), (740, 778), (700, 785),
                            (695, 750), (660, 735), (645, 660), (635, 600), (600, 545), (580, 460)]),
    ("", [(932, 658), (1042, 602), (1035, 572), (1112, 540), (1170, 668), (972, 755)]),
    ("", [(985, 792), (1255, 690), (1325, 825), (1035, 905)]),
    ("", [(1040, 928), (1193, 882), (1228, 1000), (1065, 1048)]),
    ("Secretaria da Fazenda e da Agricultura", [(762, 1012), (950, 955), (978, 1045), (1050, 1050), (1075, 1185), (830, 1235)]),
    ("Secretaria da Fazenda e da Agricultura", [(505, 1130), (600, 1095), (740, 1085), (800, 1260), (555, 1320)]),
]

def to_merc(lon, lat):
    return math.radians(lon) * R, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R

def to_lonlat(x, y):
    return math.degrees(x / R), math.degrees(2 * math.atan(math.exp(y / R)) - math.pi / 2)

def components(mask, min_px):
    mask = mask.copy()
    h, w = mask.shape
    for y0, x0 in zip(*np.nonzero(mask)):
        if not mask[y0, x0]:
            continue
        mask[y0, x0] = False
        stack, comp = [(int(x0), int(y0))], []
        while stack:
            x, y = stack.pop()
            comp.append((x, y))
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h and mask[ny, nx]:
                    mask[ny, nx] = False
                    stack.append((nx, ny))
        if len(comp) >= min_px:
            yield comp

def area(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) / 2

def outline(comp):
    """Contorno externo (cantos de pixel). Buracos são ignorados."""
    px = set(comp)
    nxt = {}
    for x, y in comp:
        for out, a, b in (((x, y - 1), (x, y), (x + 1, y)), ((x + 1, y), (x + 1, y), (x + 1, y + 1)),
                          ((x, y + 1), (x + 1, y + 1), (x, y + 1)), ((x - 1, y), (x, y + 1), (x, y))):
            if out not in px:
                nxt.setdefault(a, []).append(b)
    loops = []
    while nxt:
        start = p = next(iter(nxt))
        ring = []
        while True:
            ring.append(p)
            q = nxt[p].pop()
            if not nxt[p]:
                del nxt[p]
            p = q
            if p == start:
                break
        loops.append(ring)
    return max(loops, key=lambda r: abs(area(r)))

def simplify(pts, eps):
    """Douglas-Peucker."""
    if len(pts) < 3:
        return pts
    (ax, ay), (bx, by) = pts[0], pts[-1]
    n = math.hypot(bx - ax, by - ay)
    def dist(p):
        if n == 0:
            return math.hypot(p[0] - ax, p[1] - ay)
        return abs((bx - ax) * (ay - p[1]) - (ax - p[0]) * (by - ay)) / n
    i = max(range(1, len(pts) - 1), key=lambda k: dist(pts[k]))
    if dist(pts[i]) <= eps:
        return [pts[0], pts[-1]]
    return simplify(pts[:i + 1], eps)[:-1] + simplify(pts[i:], eps)

def ring_of(comp, eps=9.0):
    r = outline(comp)
    far = max(range(len(r)), key=lambda k: math.dist(r[0], r[k]))
    return simplify(r[:far + 1], eps)[:-1] + simplify(r[far:] + r[:1], eps)  # fechado

# largura aberta ao longo de cada eixo de rua (Pauliceia, CC BY-SA 4.0), em metros; um pouco maior que a real,
# para as ruas continuarem legíveis vistas de cima
STREET_M, WIDE_M = 10, 18
WIDE = ("Avenida", "Largo", "Praça", "Parque")
LOTS_PX = 15  # fecha as divisas de lote (~4 m) para cada quadra virar um só volume

def snap(a, b, brown, reach, half):
    """Desloca o trecho a-b (pixels) para onde há menos quadra edificada; None se não houver rua ali."""
    length = math.dist(a, b)
    if length < 1:
        return None
    nx, ny = (a[1] - b[1]) / length, (b[0] - a[0]) / length  # normal ao trecho
    t = np.linspace(0, 1, max(2, int(length / 4)))[:, None]
    off = np.arange(-half, half + 1, 3)[None, :]  # faixa amostrada em volta do eixo
    xs = a[0] + (b[0] - a[0]) * t + nx * off
    ys = a[1] + (b[1] - a[1]) * t + ny * off
    h, w = brown.shape
    def built(shift):
        x = np.clip(np.rint(xs + nx * shift).astype(int), 0, w - 1)
        y = np.clip(np.rint(ys + ny * shift).astype(int), 0, h - 1)
        return brown[y, x].mean()
    # empate: fica com o menor deslocamento
    best = min(range(-reach, reach + 1, 2), key=lambda d: (built(d), abs(d)))
    if built(best) > 0.55:  # nomes de rua escurecem a via
        return None
    return [(a[0] + nx * best, a[1] + ny * best), (b[0] + nx * best, b[1] + ny * best)]

def cut_streets(mask_img, brown, bbox, mpp):
    """Apaga da máscara as ruas de 1930: bordas retas e nada de bloco no meio da via."""
    x1, y1 = to_merc(*bbox[:2])
    x2, y2 = to_merc(*bbox[2:])
    w, h = mask_img.size
    path = pathlib.Path(__file__).resolve().parent.parent / "data/pauliceia-ruas-1930.geojson"
    draw = ImageDraw.Draw(mask_img)
    reach, half = round(7 / mpp), round(6 / 2 / mpp)
    cut = guessed = 0
    for f in json.loads(path.read_text(encoding="utf-8"))["features"]:
        g = f["geometry"]
        width = WIDE_M if str(f["properties"].get("name") or "").startswith(WIDE) else STREET_M
        for line in g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]:
            pts = [((x - x1) / (x2 - x1) * w, (y2 - y) / (y2 - y1) * h) for x, y in (to_merc(*c[:2]) for c in line)]
            for a, b in zip(pts, pts[1:]):
                moved = snap(a, b, brown, reach, half)
                if moved is None:  # rótulo ou mancha escondem a via: vale o eixo do Pauliceia
                    moved = [a, b]
                    guessed += 1
                cut += 1
                draw.line(moved, fill=0, width=round(width / mpp))
                for x, y in moved:  # pontas arredondadas, sem dentes nas esquinas
                    r = width / mpp / 2
                    draw.ellipse((x - r, y - r, x + r, y + r), fill=0)
    print(cut, "trechos de rua abertos;", guessed, "sem ajuste ao SARA")
    return mask_img

def px_to_lonlat(px, py, bbox, size):
    x1, y1 = to_merc(*bbox[:2])
    x2, y2 = to_merc(*bbox[2:])
    return list(to_lonlat(x1 + px / size[0] * (x2 - x1), y2 - py / size[1] * (y2 - y1)))

def in_hand_area(coords):
    lon = sum(c[0] for c in coords[:-1]) / (len(coords) - 1)
    lat = sum(c[1] for c in coords[:-1]) / (len(coords) - 1)
    x0, y0, x1, y1 = HAND_AREA
    west, north = px_to_lonlat(x0, y0, HAND_BBOX, HAND_SIZE)
    east, south = px_to_lonlat(x1, y1, HAND_BBOX, HAND_SIZE)
    return west <= lon <= east and south <= lat <= north

def feature(i, coords, name="", hand=False):
    return {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [coords]},
            "properties": {
                "id": f"sara-{i}", "name": name, "height": 9, "hand": hand,
                "footprint_seal": "Inferido",  # lido do mapa por máquina ou por mim, sem revisão humana
                "height_seal": "Típico",       # altura padrão, sem dado do lugar
                "source": "Mapa SARA Brasil 1930 (GeoSampa), ruas do Pauliceia 2.0 (CC BY-SA 4.0), " +
                          ("contorno traçado à mão pelo Claude" if hand else "vetorização automática por cor"),
            }}

def self_check():
    quadra = np.ones((100, 100), bool)
    quadra[:, 40:60] = False  # rua vertical em x 40..59
    moved = snap((60, 10), (60, 90), quadra, 20, 6)
    assert moved and abs(moved[0][0] - 50) <= 4, moved
    assert snap((10, 10), (10, 90), np.ones((100, 100), bool), 20, 6) is None
    m = np.zeros((20, 20), bool)
    m[5:15, 5:15] = True
    m[9:11, 9:11] = False  # buraco deve ser ignorado
    (c,) = components(m, 10)
    ring = ring_of(c, 0.5)
    assert ring[0] == ring[-1] and len(ring) == 5 and abs(area(ring[:-1])) == 100, ring

def main():
    x1, y1 = to_merc(*BBOX[:2])
    x2, y2 = to_merc(*BBOX[2:])
    w, h = SIZE, round(SIZE * (y2 - y1) / (x2 - x1))
    url = ("https://raster.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wms?service=WMS&version=1.1.1"
           "&request=GetMap&layers=SaraBrasil_1930&styles=&srs=EPSG:3857&format=image/png"
           f"&bbox={x1},{y1},{x2},{y2}&width={w}&height={h}")
    with urllib.request.urlopen(url, timeout=300) as resp:
        img = Image.open(io.BytesIO(resp.read())).convert("RGB")
    img = img.filter(ImageFilter.MedianFilter(5))
    a = np.asarray(img).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    brown = (r > 90) & (r < 205) & (r - b > 35) & (r - g > 15)  # quadra edificada; rua e praça são claras
    m = Image.fromarray((brown * 255).astype(np.uint8))
    m = m.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MaxFilter(9))  # remove ruído e pontes < ~2 m
    m = m.filter(ImageFilter.MaxFilter(LOTS_PX)).filter(ImageFilter.MinFilter(LOTS_PX))
    mpp = (x2 - x1) / w * math.cos(math.radians(BBOX[1]))  # metros reais por pixel
    m = cut_streets(m, g <= 135, BBOX, mpp)  # rua é clara (verde alto); quadra é escura
    mask = np.asarray(m) > 127

    feats = []
    for comp in components(mask, int(150 / mpp ** 2)):  # ignora manchas < 150 m²
        ring = ring_of(comp)
        if len(ring) < 4 or len(comp) < 0.4 * abs(area(ring[:-1])):  # rendilhado = ruído de praça/rótulo
            continue
        coords = [px_to_lonlat(px, py, BBOX, (w, h)) for px, py in ring]
        if not in_hand_area(coords):
            feats.append(feature(len(feats), coords))
    assert feats, "nenhum quarteirão extraído: o WMS mudou ou os limiares de cor falharam"
    for name, pts in HAND:
        ring = [px_to_lonlat(px, py, HAND_BBOX, HAND_SIZE) for px, py in pts + pts[:1]]
        feats.append(feature(len(feats), ring, name, hand=True))
    out = pathlib.Path(__file__).resolve().parent.parent / "data/sara-1930.geojson"
    json.dump({"type": "FeatureCollection", "features": feats}, open(out, "w", encoding="utf-8"), ensure_ascii=False)
    print(len(feats), "polígonos;", round(mpp, 2), "m/px")
    if len(sys.argv) > 1:
        m.save(sys.argv[1])  # máscara para inspeção

self_check()
main()
