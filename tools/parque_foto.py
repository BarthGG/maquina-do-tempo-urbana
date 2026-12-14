"""Planta o Anhangabaú como na foto: projeta no chão pontos marcados nela, com a câmera já resolvida.

Entrada: a "view" alinhada em data/lugares-1930.json (rodar depois de tools/alinhar_foto.py).
Saída: data/parque-1930.json. Terreno plano, como no modelo.
"""
import json, math, pathlib

DATA = pathlib.Path(__file__).resolve().parent.parent / "data"
ORIGIN = (-46.6345, -23.5475)
MX, MY = 102000, 111000

# pixels da foto de 960x702. Plantas: pé, centro da copa e raio da copa
PLANTS = [
    ("palmeira", (55, 672), (60, 100), 70), ("palmeira", (138, 620), (138, 475), 122),
    ("palmeira", (745, 606), (750, 540), 68), ("palmeira", (950, 672), (918, 135), 80),
    *[("palmeira", (x, y), (x, y - 32), 15) for x, y in ((635, 452), (700, 455), (760, 448), (825, 440), (885, 430))],
    ("arvore", (481, 628), (464, 512), 112), ("arvore", (285, 555), (290, 472), 75),
    ("arvore", (380, 525), (385, 468), 48), ("arvore", (600, 555), (598, 505), 52),
    ("arvore", (905, 540), (892, 478), 40), ("arvore", (690, 505), (695, 478), 30),
    ("arvore", (540, 500), (540, 452), 36),
    ("moita", (607, 597), (607, 584), 18), ("moita", (606, 572), (606, 556), 15), ("moita", (876, 575), (876, 556), 18),
]
BEDS = [[(72, 655), (130, 626), (252, 614), (245, 640), (112, 668)],
        [(645, 596), (705, 584), (815, 592), (805, 618), (665, 622)]]
PATHS = [[(135, 698), (205, 640), (285, 613), (525, 601), (525, 618), (315, 631), (238, 698)]]
BENCHES = [((297, 612), 1), ((468, 622), 5)]  # pé do banco e quantos sentados
POSTS = [((268, 637), 372), ((822, 545), 383), ((941, 572), 402)]  # pé e y do topo


def ground(view, px):
    """Ponto do chão visto no pixel: (x, y, metros por pixel nessa distância)."""
    f, cx, cy = view["photo"][:3]
    b, p = math.radians(view["bearing"]), math.radians(view["pitch"])
    forward = (math.sin(b) * math.sin(p), math.cos(b) * math.sin(p), -math.cos(p))
    right = (math.cos(b), -math.sin(b), 0.0)
    down = (-math.sin(b) * math.cos(p), -math.cos(b) * math.cos(p), -math.sin(p))
    ray = [forward[i] + right[i] * (px[0] - cx) / f + down[i] * (px[1] - cy) / f for i in range(3)]
    assert ray[2] < 0, f"pixel acima do horizonte: {px}"
    t = -view["altitude"] / ray[2]
    eye = ((view["eye"][0] - ORIGIN[0]) * MX, (view["eye"][1] - ORIGIN[1]) * MY)
    return eye[0] + ray[0] * t, eye[1] + ray[1] * t, t / f


def to_ll(x, y):
    return [round(ORIGIN[0] + x / MX, 7), round(ORIGIN[1] + y / MY, 7)]


def self_check():
    view = {"eye": list(ORIGIN), "altitude": 10, "bearing": 0, "pitch": 90, "photo": [1000, 480, 351, 960, 702]}
    x, y, scale = ground(view, (580, 451))  # 100 px abaixo do horizonte, 100 px à direita
    assert math.isclose(y, 100) and math.isclose(x, 10) and math.isclose(scale, 0.1), (x, y, scale)


def main():
    places = json.loads((DATA / "lugares-1930.json").read_text(encoding="utf-8"))
    view = next(p for p in places if p["id"] == "anhangabau")["view"]
    items = []
    for kind, base, crown, radius in PLANTS:
        x, y, scale = ground(view, base)
        items.append({"tipo": kind, "em": to_ll(x, y), "altura": round((base[1] - crown[1]) * scale, 1),
                      "raio": round(radius * scale, 1)})
    for kind, shapes in (("canteiro", BEDS), ("caminho", PATHS)):
        items += [{"tipo": kind, "anel": [to_ll(*ground(view, p)[:2]) for p in shape]} for shape in shapes]
    for base, seated in BENCHES:
        items.append({"tipo": "banco", "em": to_ll(*ground(view, base)[:2]), "gente": seated, "rumo": view["bearing"]})
    for base, top in POSTS:
        x, y, scale = ground(view, base)
        items.append({"tipo": "poste", "em": to_ll(x, y), "altura": round((base[1] - top) * scale, 1)})
    (DATA / "parque-1930.json").write_text(json.dumps(items, separators=(",", ":")), encoding="utf-8")
    print(len(items), "itens no parque")


self_check()
main()
