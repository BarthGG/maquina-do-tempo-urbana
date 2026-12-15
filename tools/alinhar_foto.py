"""Alinha as fotos de 1930 ao modelo: acha a câmera de cada fotógrafo e a planta dos dois Palacetes Prates.

Pontos marcados à mão (px da imagem em img/1930/) <-> cantos do modelo, resolvidos por mínimos quadrados.
Cinco fotos veem os Palacetes e dividem a mesma geometria; a do Theatro usa o contorno do OpenStreetMap;
as de rua sem prédio conhecido saem do ponto de fuga. Saídas: "view" em data/lugares-1930.json e os
palacetes em data/areas-1930.geojson (rodar depois de tools/areas_1930.py, que volta ao traçado à mão).
"""
import json, math, pathlib
import numpy as np

DATA = pathlib.Path(__file__).resolve().parent.parent / "data"
ORIGIN = (-46.6345, -23.5475)
MX, MY = 102000, 111000  # metros por grau
INSET = 0.16  # cúpulas recuadas do canto, como em cidade3d.js
N, S = "Palacete Prates (Prefeitura)", "Palacete Prates"
PITCH = 84  # o MapLibre 5.6 erra a câmera em 85

# cantos: 0 frente-esquerda (noroeste), 1 frente-direita (sudoeste), 2 sudeste, 3 nordeste
# (palacete, canto, nível, x, y); None = só a outra coordenada vale
PHOTOS = {
    "anhangabau": {"size": (960, 702), # presa à solução da foto sozinha, a mais confiável: parque aberto, dois palacetes inteiros
        "cam": [(-354, 12), (216, 12), (9, 2), (129, 3), (PITCH, 0.01), (1170, 80), (475, 25), (466, 30)],
        "marks": [(N, 0, "dome", 144, 175), (N, 1, "dome", 337.5, 189), (N, 0, "cornice", 121, 265), (N, 1, "cornice", 365, 270),
                  (N, 3, "cornice", 86, None), (N, 0, "base", None, 410), (N, 1, "base", None, 410),
                  (S, 0, "dome", 682.5, 185), (S, 1, "dome", 821, 195), (S, 0, "cornice", 660, 259), (S, 1, "cornice", 849, 264),
                  (S, 3, "cornice", 586, None), (S, 0, "base", None, 405), (S, 1, "base", None, 405)],
        "outline": [("sampaio", 20, 338, 433)], "top": [("sampaio", 121)]},
    "sampaio": {"size": (630, 430), "cam": [(-330, 60), (140, 60), (8, 8), (95, 25), (PITCH, 0.01), (750, 300), (315, 30), (290, 90)],
        "marks": [(N, 0, "dome", 99, 77), (N, 1, "dome", 293, 52), (N, 0, "cornice", 62, 177), (N, 1, "cornice", 328, 168),
                  (N, 2, "cornice", 409, 190), (N, 0, "base", 62, 335), (N, 1, "base", 328, 335)],
        "outline": [("sampaio", 20, 449, 587)], "top": [("sampaio", 12)]},
    "martinelli": {"size": (481, 611), "cam": [(-320, 60), (140, 60), (20, 12), (75, 20), (PITCH, 0.01), (650, 300), (240, 25), (300, 120)],
        "marks": [(N, 0, "dome", 281, 147), (N, 1, "dome", 403, 126), (N, 0, "cornice", 260, 208), (N, 1, "cornice", 428, 197),
                  (N, 0, "base", 260, 318), (N, 1, "base", 428, 318)],
        "outline": [("martinelli", 30, 77, 284)], "top": []},
    "prates": {"size": (500, 317), "cam": [(-215, 30), (125, 30), (18, 6), (185, 20), (PITCH, 0.01), (420, 150), (250, 60), (200, 60)],
        "marks": [(S, 0, "dome", 372, 6), (S, 0, "cornice", 404, 106), (S, 3, "cornice", 195, 104), (S, 2, "cornice", 140, 121),
                  (S, 3, "base", 197, 292), (S, 2, "base", 140, 218)],
        "outline": [], "top": []},
    "libero": {"size": (800, 629), "cam": [(-121, 5), (202, 30), (9, 2), (207, 10), (PITCH, 0.01), (780, 200), (200, 150), (465, 40)],
        "marks": [(N, 3, "cornice", 298, 224), (N, 2, "cornice", 224, 278), (N, 3, "base", 293, 470), (N, 2, "base", 227, 437),
                  (S, 3, "cornice", 218, 298), (S, 2, "cornice", 161, 318), (S, 3, "base", 203, 423)],
        "outline": [], "top": [], "vanish": (N, 3, 2, 85, 385)},  # a rua segue a face leste do palacete
    "teatro": {"size": (960, 651), "cam": [(-290, 25), (135, 25), (30, 12), (-60, 15), (PITCH, 0.01), (1100, 400), (480, 60), (330, 150)],
        "marks": [], "outline": [("teatro", 10, 337, 657)], "top": [],
        "points": [("teatro-cornija", None, 209), ("teatro-base", None, 290), ("teatro-cupula", 482, 147)]},
}
# onde casas do modelo tapariam o assunto da foto: colunas da imagem e distâncias (m) a deixar livres
WEDGES = {"libero": (190, 433, 6, 85), "martinelli": (0, 481, 0, 150), "teatro": (0, 960, 0, 150)}
# só a câmera é aproveitada: a praça da foto não existe no modelo, então não há o que sobrepor
NO_OVERLAY = {"sao-bento"}
NO_VIEW = {"martinelli"}  # foto posterior a 1930: entra no ajuste, mas o app não a sobrepõe
# fotos de rua: o ponto de fuga dá a direção; a câmera fica no eixo, na altura indicada
STREETS = {
    "rua-xv": {"size": (709, 539), "focal": 650, "vanish": (292, 372), "eye": (-46.63433, -23.54575), "height": 1.7, "bearing": 175},
    "sao-bento": {"size": (960, 727), "focal": 900, "vanish": (677, 340), "eye": (-46.63405, -23.54433), "height": 7.5, "bearing": -40},
}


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


def footprints():
    elements = json.loads((DATA / "elements.geojson").read_text(encoding="utf-8"))
    ids = {"sampaio": "osm-way-329385698", "martinelli": "osm-way-191607150", "teatro": "osm-way-46927931"}
    return {k: np.array([to_m(p) for p in next(f for f in elements["features"] if f["properties"]["id"] == v)["geometry"]["coordinates"][0][:-1]])
            for k, v in ids.items()}


def teatro_points(ring):
    centre = ring.mean(axis=0)
    front = np.array(to_m((-46.6381, -23.5455))) - centre  # como em cidade3d.js
    dome = centre + 9 * front / np.linalg.norm(front)
    return {"teatro-cornija": (*centre, 21), "teatro-base": (*centre, 0), "teatro-cupula": (*dome, 36)}


def main():
    areas = json.loads((DATA / "areas-1930.geojson").read_text(encoding="utf-8"))
    palaces = {f["properties"]["name"]: f for f in areas["features"] if f["properties"]["kind"] == "palacete"}
    ground = footprints()
    centres = {n: np.mean([to_m(p) for p in palaces[n]["geometry"]["coordinates"][0][:-1]], axis=0) for n in (N, S)}

    # comuns: cornija, ponta da cúpula acima dela, topo do Sampaio; 5 por palacete; depois 8 por foto
    # (valor inicial, desvio tolerado): o desvio é o que prende a solução ao que se sabe fora das fotos
    prior = [(20, 4), (11, 3), (50, 3)]
    for name in (N, S):
        prior += [(centres[name][0], 12), (centres[name][1], 12), (305, 15), (30, 6), (30, 8)]
    for photo in PHOTOS.values():
        prior += photo["cam"]
    mean = np.array([p[0] for p in prior], float)
    sigma = np.array([p[1] for p in prior], float)

    def photo_residuals(x, k, photo):
        hc, hd, hs = x[:3]
        cam = x[13 + 8 * k:21 + 8 * k]
        rect = {N: rectangle(*x[3:8]), S: rectangle(*x[8:13])}
        out = []
        for name, corner, level, px, py in photo["marks"]:
            c = rect[name][corner]
            if level == "dome":
                c = c + (np.mean(rect[name], axis=0) - c) * INSET
            got = project(cam, [(*c, {"base": 0, "cornice": hc, "dome": hc + hd}[level])])[0]
            out += [(got[i] - v) / 5 for i, v in enumerate((px, py)) if v is not None]
        for key, z, left, right in photo["outline"]:
            sides = project(cam, [(*p, z) for p in ground[key]])[:, 0]
            out += [(sides.min() - left) / 6, (sides.max() - right) / 6]
        for key, top in photo["top"]:
            out.append((project(cam, [(*ground[key].mean(axis=0), hs)])[0][1] - top) / 6)
        for key, px, py in photo.get("points", []):
            got = project(cam, [teatro_points(ground["teatro"])[key]])[0]
            out += [(got[i] - v) / 6 for i, v in enumerate((px, py)) if v is not None]
        if "vanish" in photo:
            name, near, far, px, py = photo["vanish"]
            way = rect[name][far] - rect[name][near]
            got = project(cam, [(*(cam[:2] + way / np.linalg.norm(way) * 1e5), cam[2])])[0]
            out += [(got[0] - px) / 10, (got[1] - py) / 10]
        return out

    def residuals(x):
        return np.concatenate([np.concatenate([photo_residuals(x, k, p) for k, p in enumerate(PHOTOS.values())]), (x - mean) / sigma])

    x = lm(residuals, mean)
    hc, hd, hs = x[:3]
    print("cornija %.1f m, cúpula +%.1f m, Sampaio %.1f m" % (hc, hd, hs))
    views, wedges = {}, {}
    for k, (key, photo) in enumerate(PHOTOS.items()):
        cam = x[13 + 8 * k:21 + 8 * k]
        errors = np.array(photo_residuals(x, k, photo))
        rms = math.sqrt(np.mean(errors ** 2))
        print("%-11s erro %.1f  x=%.0f y=%.0f z=%.1f rumo=%.1f foco=%.0f principal=(%.0f, %.0f)" % (key, rms, *cam[:4], *cam[5:]))
        views[key] = view(cam, photo["size"])
        if key in WEDGES:
            wedges[key] = wedge(cam, *WEDGES[key])
    for key, street in STREETS.items():
        (px, py), f = street["vanish"], street["focal"]
        cam = (*to_m(street["eye"]), street["height"], street["bearing"], PITCH, f, px, py + f * math.tan(math.radians(90 - PITCH)))
        views[key] = view(cam, street["size"])
        if key in NO_OVERLAY:
            del views[key]["photo"]

    for i, name in enumerate((N, S)):
        corners = rectangle(*x[3 + 5 * i:8 + 5 * i])
        print(name, "centro (%.0f, %.0f) fachada %.0f° %.0f x %.0f m" % tuple(x[3 + 5 * i:8 + 5 * i]))
        palaces[name]["geometry"]["coordinates"] = [[to_ll(*c) for c in corners + corners[:1]]]
        palaces[name]["properties"].update(height=round(float(hc), 1), dome=round(float(hd), 1))
    cam = x[13:21]
    # o que a foto mostra livre entre o fotógrafo e os palacetes: ali o app não desenha casas, só arbustos
    eye = cam[:2]
    ahead = np.array([math.sin(math.radians(cam[3])), math.cos(math.radians(cam[3]))])
    side = np.array([ahead[1], -ahead[0]])
    north, south = (rectangle(*x[3 + 5 * i:8 + 5 * i]) for i in (0, 1))
    facades = [c + (eye - c) / np.linalg.norm(eye - c) * 3 for c in (north[0], north[1], south[0], south[1])]
    clear = [eye - side * 25 - ahead * 15, *facades, eye + side * 25 - ahead * 15]
    zones = {"anhangabau": (eye, clear), **wedges}
    areas["features"] = [f for f in areas["features"] if f["properties"]["kind"] != "vista"] + [{
        "type": "Feature", "properties": {"kind": "vista", "id": key, "name": f"Vista livre na foto: {key}", "eye": to_ll(*at)},
        "geometry": {"type": "Polygon", "coordinates": [[to_ll(*c) for c in ring + ring[:1]]]}} for key, (at, ring) in zones.items()]
    (DATA / "areas-1930.geojson").write_text(json.dumps(areas, ensure_ascii=False), encoding="utf-8")

    path = DATA / "lugares-1930.json"
    places = json.loads(path.read_text(encoding="utf-8"))
    for place in places:
        if place["id"] in views and place["id"] not in NO_VIEW:
            place["view"] = views[place["id"]]
    path.write_text("[\n" + ",\n".join(" " + json.dumps(p, ensure_ascii=False, separators=(",", ":")) for p in places) + "\n]\n",
                    encoding="utf-8")


def wedge(cam, left, right, near, far):
    """Fatia do chão entre duas colunas da imagem, vista pela câmera resolvida."""
    b, f, cx = math.radians(cam[3]), cam[5], cam[6]
    eye = np.array(cam[:2])
    ahead, side = np.array([math.sin(b), math.cos(b)]), np.array([math.cos(b), -math.sin(b)])
    at = lambda u, d: eye + (ahead + side * (u - cx) / f) * d
    # com um quadrado em volta do fotógrafo, para ele não ficar dentro de uma casa
    behind = [eye - ahead * 8 + side * 8 * s for s in (-1, 1)]
    return eye, [behind[0], at(left, near), at(left, far), at(right, far), at(right, near), behind[1]]


def view(cam, size):
    # "photo": foco e ponto principal em px da imagem, para o app sobrepor a foto no lugar certo
    return {"eye": to_ll(cam[0], cam[1]), "altitude": round(float(cam[2]), 1), "bearing": round(float(cam[3]), 1),
            "pitch": round(float(cam[4]), 1), "photo": [round(float(cam[5])), round(float(cam[6])), round(float(cam[7])), *size]}


self_check()
main()
