"""Volumes da Igreja e Colégio em 1862 -> data/colegio-1862.geojson.

Posição: contorno da reconstrução atual (OSM way 205784140), que ocupa o local.
Forma: lida da foto de Militão (ala de 2 pavimentos, torre, fachada da igreja à direita).
shortcut: blocos sem janelas nem telhado inclinado; modelar em Blender se o teste pedir mais detalhe.
"""
import json, math, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
osm = json.load(open(root / "data/osm-buildings.json", encoding="utf-8"))["elements"]
foot = next(e for e in osm if e["id"] == 205784140)["geometry"]

LON0, LAT0, MX, MY = -46.6330, -23.5478, 102000, 111000  # metros por grau nesta latitude
def to_m(lon, lat): return (lon - LON0) * MX, (lat - LAT0) * MY
def to_deg(x, y): return [LON0 + x / MX, LAT0 + y / MY]

P = [to_m(p["lon"], p["lat"]) for p in foot]
A, B = P[2], P[10]  # fachada oeste (voltada para o pátio): canto sul -> canto norte
L = math.dist(A, B)
u = ((B[0] - A[0]) / L, (B[1] - A[1]) / L)  # ao longo da fachada, para o norte
v = (u[1], -u[0])                           # para dentro do prédio (leste)

def rect(u0, u1, v0, v1):
    pts = [(u0, v0), (u1, v0), (u1, v1), (u0, v1), (u0, v0)]
    return [to_deg(A[0] + a * u[0] + b * v[0], A[1] + a * u[1] + b * v[1]) for a, b in pts]

def inside(pt, poly):
    x, y, hit = pt[0], pt[1], False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            hit = not hit
    return hit

WALL, ROOF = "#efe6d2", "#8a4a32"
feats = []
def add(name, box, base, height, color):
    feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [rect(*box)]},
                  "properties": {"id": f"colegio-{len(feats)}", "name": name, "base": base, "height": height,
                                 "color": color, "footprint_seal": "Inferido", "height_seal": "Típico",
                                 "source": "Forma: foto de Militão, 1862. Posição: reconstrução atual (OSM, ODbL). "
                                           "Medidas escolhidas pelo Claude."}})

# nome, caixa (u0, u1, v0, v1) em metros, altura da parede
for name, (u0, u1, v0, v1), h in [("Igreja do Colégio", (0.5, 13, 2, 24), 13),
                                  ("Ala do Colégio (Palácio do Governo)", (21, L - 0.5, 2, 13), 9)]:
    add(name, (u0, u1, v0, v1), 0, h, WALL)
    add(name, (u0, u1, v0 + 1.5, v1 - 1.5), h, h + 1.5, ROOF)      # telhado em 2 degraus
    add(name, (u0, u1, v0 + 3.5, v1 - 3.5), h + 1.5, h + 3, ROOF)
tower = (13, 21, 2, 10)
add("Torre da igreja", tower, 0, 23, WALL)
for i in range(3):  # cobertura piramidal
    add("Torre da igreja", (13 + i, 21 - i, 2 + i, 10 - i), 23 + i * 1.5, 24.5 + i * 1.5, ROOF)

outline = [to_deg(*p) for p in P]
assert all(inside(c, outline) for f in feats for c in f["geometry"]["coordinates"][0]), "volume fora do contorno"
json.dump({"type": "FeatureCollection", "features": feats},
          open(root / "data/colegio-1862.geojson", "w", encoding="utf-8"), ensure_ascii=False)
mid = to_deg(A[0] + L / 2 * u[0], A[1] + L / 2 * u[1])
print(len(feats), "volumes; câmera:", [round(c, 6) for c in mid], "bearing", round(math.degrees(math.atan2(*v))))
