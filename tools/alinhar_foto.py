"""Alinha a foto do Anhangabaú ao modelo: acha a câmera do fotógrafo e a planta dos dois Palacetes Prates.

Pontos marcados à mão na foto (960x702 px) <-> cantos do modelo, resolvidos por mínimos quadrados.
Saídas: "view" em data/lugares-1930.json e os dois palacetes em data/areas-1930.geojson
(rodar depois de tools/areas_1930.py, que volta ao traçado à mão).
"""
import json, math, pathlib
import numpy as np

DATA = pathlib.Path(__file__).resolve().parent.parent / "data"
ORIGIN = (-46.6345, -23.5475)
MX, MY = 102000, 111000  # metros por grau
SIZE = (960, 702)
INSET = 0.16  # cúpulas recuadas do canto, como em cidade3d.js

# x, y na foto; None = só a coordenada que importa
PALACES = {
    "Palacete Prates (Prefeitura)": {  # o da esquerda (norte)
        "dome_l": (144, 175), "dome_r": (337.5, 189), "edge_l": (121, 265), "edge_r": (365, 270),
        "back_l": (86, None), "base_l": (None, 410), "base_r": (None, 410)},
    "Palacete Prates": {  # o da direita (sul)
        "dome_l": (682.5, 185), "dome_r": (821, 195), "edge_l": (660, 259), "edge_r": (849, 264),
        "back_l": (586, None), "base_l": (None, 405), "base_r": (None, 405)},
}
SAMPAIO = {"top": 121, "left": 338, "right": 433}


def to_m(p):
    return (p[0] - ORIGIN[0]) * MX, (p[1] - ORIGIN[1]) * MY


def to_ll(x, y):
    return [round(ORIGIN[0] + x / MX, 7), round(ORIGIN[1] + y / MY, 7)]


def project(cam, points):
    """Câmera sem rolagem: posição (m), rumo, inclinação (90 = nível), foco (px) e ponto principal."""
    x, y, z, bearing, pitch, f, cx, cy = cam
    b, p = math.radians(bearing), math.radians(pitch)
    forward = np.array([math.sin(b) * math.sin(p), math.cos(b) * math.sin(p), -math.cos(p)])
    right = np.array([math.cos(b), -math.sin(b), 0.0])
    down = np.cross(forward, right)
    d = np.asarray(points, float) - (x, y, z)
    depth = np.maximum(d @ forward, 1.0)
    return np.stack([cx + f * (d @ right) / depth, cy + f * (d @ down) / depth], axis=1)


def rectangle(cx, cy, facing, width, depth):
    """Cantos [frente-esquerda, frente-direita, fundo-direita, fundo-esquerda], vistos por quem olha a fachada."""
    a = math.radians(facing)
    n = np.array([math.sin(a), math.cos(a)])   # para fora da fachada
    r = np.array([-n[1], n[0]])                # direita de quem olha de fora
    c = np.array([cx, cy])
    return [c + n * depth / 2 - r * width / 2, c + n * depth / 2 + r * width / 2,
            c - n * depth / 2 + r * width / 2, c - n * depth / 2 - r * width / 2]


def lm(residuals, start, steps=200):
    """Levenberg-Marquardt com derivadas numéricas."""
    x = np.array(start, float)
    r, damping = residuals(x), 1e-2
    for _ in range(steps):
        jac = np.stack([(residuals(x + dx) - r) / 1e-5 for dx in np.eye(len(x)) * 1e-5], axis=1)
        a, g = jac.T @ jac, jac.T @ r
        step = -np.linalg.solve(a + damping * np.diag(np.diag(a) + 1e-9), g)
        trial = residuals(x + step)
        if trial @ trial < r @ r:
            x, r, damping = x + step, trial, damping / 3
        else:
            damping *= 5
            if damping > 1e8:
                break
    return x


def self_check():
    cam = [10.0, -20.0, 6.0, 115.0, 87.0, 900.0, 470.0, 420.0]
    pts = np.array([[80, -60, 0], [90, -30, 25], [60, -80, 12], [120, -40, 40], [100, -90, 3], [70, -50, 30]], float)
    seen = project(cam, pts)
    found = lm(lambda c: (project(c, pts) - seen).ravel(), [0, 0, 10, 100, 84, 1000, 480, 351])
    assert np.abs(project(found, pts) - seen).max() < 0.5, found


def main():
    areas = json.loads((DATA / "areas-1930.geojson").read_text(encoding="utf-8"))
    elements = json.loads((DATA / "elements.geojson").read_text(encoding="utf-8"))
    palaces = {f["properties"]["name"]: f for f in areas["features"] if f["properties"]["kind"] == "palacete"}
    sampaio = next(f for f in elements["features"] if f["properties"]["id"] == "osm-way-329385698")
    tower = np.array([to_m(p) for p in sampaio["geometry"]["coordinates"][0][:-1]])
    centres = {n: np.mean([to_m(p) for p in palaces[n]["geometry"]["coordinates"][0][:-1]], axis=0) for n in PALACES}

    # incógnitas: câmera (8), altura da cornija, da ponta da cúpula acima dela, do Sampaio; e 5 por palacete
    # (valor inicial, desvio tolerado): o desvio é o que prende a solução ao que se sabe fora da foto
    prior = [(-370, 80), (140, 80), (8, 8), (118, 20), (84, 0.01), (1100, 400), (480, 40), (420, 100),
             (20, 4), (11, 3), (50, 3)]
    for name in PALACES:
        cx, cy = centres[name]
        prior += [(cx, 12), (cy, 12), (305, 15), (30, 6), (30, 8)]
    mean = np.array([p[0] for p in prior], float)
    sigma = np.array([p[1] for p in prior], float)

    def residuals(x):
        cam, hc, hd, hs = x[:8], x[8], x[9], x[10]
        out = []
        for i, (name, seen) in enumerate(PALACES.items()):
            corners = rectangle(*x[11 + 5 * i:16 + 5 * i])
            centre = np.mean(corners, axis=0)
            dome = [(*(c + (centre - c) * INSET), hc + hd) for c in corners[:2]]
            pts = dome + [(*corners[0], hc), (*corners[1], hc), (*corners[3], hc), (*corners[0], 0), (*corners[1], 0)]
            keys = ["dome_l", "dome_r", "edge_l", "edge_r", "back_l", "base_l", "base_r"]
            for key, got in zip(keys, project(cam, pts)):
                out += [(got[k] - seen[key][k]) / 4 for k in (0, 1)
                        if seen[key][k] is not None and not (key.startswith("edge") and k == 1 and False)]
        sides = project(cam, [(*p, 20) for p in tower])[:, 0]
        tops = project(cam, [(*tower.mean(axis=0), hs)])[0]
        out += [(sides.min() - SAMPAIO["left"]) / 6, (sides.max() - SAMPAIO["right"]) / 6, (tops[1] - SAMPAIO["top"]) / 5]
        return np.concatenate([out, (x - mean) / sigma])

    x = lm(residuals, mean)
    errors = residuals(x)[:-len(mean)]
    cam, hc, hd, hs = x[:8], x[8], x[9], x[10]
    print("erro típico: %.1f desvios (1 desvio = 4 a 6 px)" % math.sqrt(np.mean(errors ** 2)))
    print("câmera: x=%.0f y=%.0f z=%.1f rumo=%.1f inclinação=%.1f foco=%.0f principal=(%.0f, %.0f)" % tuple(cam))
    print("cornija %.1f m, cúpula +%.1f m, Sampaio %.1f m" % (hc, hd, hs))

    for i, name in enumerate(PALACES):
        corners = rectangle(*x[11 + 5 * i:16 + 5 * i])
        print(name, "centro (%.0f, %.0f) fachada %.0f° %.0f x %.0f m" % tuple(x[11 + 5 * i:16 + 5 * i]))
        palaces[name]["geometry"]["coordinates"] = [[to_ll(*c) for c in corners + corners[:1]]]
        palaces[name]["properties"].update(height=round(float(hc), 1), dome=round(float(hd), 1))
    # o que a foto mostra livre entre o fotógrafo e os palacetes: ali o app não desenha casas, só arbustos
    eye = cam[:2]
    ahead = np.array([math.sin(math.radians(cam[3])), math.cos(math.radians(cam[3]))])
    side = np.array([ahead[1], -ahead[0]])
    north, south = (rectangle(*x[11 + 5 * i:16 + 5 * i]) for i in (0, 1))
    facades = [c + (eye - c) / np.linalg.norm(eye - c) * 3 for c in (north[0], north[1], south[0], south[1])]
    clear = [eye - side * 25 - ahead * 15, *facades, eye + side * 25 - ahead * 15]
    areas["features"] = [f for f in areas["features"] if f["properties"]["kind"] != "vista"] + [{
        "type": "Feature", "properties": {"kind": "vista", "name": "Vista livre na foto do Anhangabaú"},
        "geometry": {"type": "Polygon", "coordinates": [[to_ll(*c) for c in clear + clear[:1]]]}}]
    (DATA / "areas-1930.geojson").write_text(json.dumps(areas, ensure_ascii=False), encoding="utf-8")

    path = DATA / "lugares-1930.json"
    places = json.loads(path.read_text(encoding="utf-8"))
    place = next(p for p in places if p["id"] == "anhangabau")
    place["view"] = {"eye": to_ll(cam[0], cam[1]), "altitude": round(float(cam[2]), 1), "bearing": round(float(cam[3]), 1),
                     "pitch": round(float(cam[4]), 1),
                     # foco e ponto principal em px da foto: o app usa para sobrepor a imagem no lugar certo
                     "photo": [round(float(cam[5])), round(float(cam[6])), round(float(cam[7])), *SIZE]}
    path.write_text("[\n" + ",\n".join(" " + json.dumps(p, ensure_ascii=False, separators=(",", ":")) for p in places) + "\n]\n",
                    encoding="utf-8")


self_check()
main()
