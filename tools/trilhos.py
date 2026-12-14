"""Linhas de bonde do Pauliceia (camada de 1914) encaixadas nos eixos das ruas -> data/trilhos-1930.geojson.

As rotas originais ficam, em média, a 7 m das ruas: desenhadas como estão, os trilhos passariam sobre as casas.
Aqui entra cada trecho de rua que tem uma rota por perto e mais ou menos na mesma direção.
"""
import json, math, pathlib

DATA = pathlib.Path(__file__).resolve().parent.parent / "data"
NEAR, STEP = 18, 5  # metros


def to_m(p):
    return (p[0] + 46.6345) * 102000, (p[1] + 23.5475) * 111000


def lines(name):
    for f in json.loads((DATA / name).read_text(encoding="utf-8"))["features"]:
        g = f["geometry"]
        if "Line" in g["type"]:
            yield from ([g["coordinates"]] if g["type"] == "LineString" else g["coordinates"])


def near(p, direction, routes):
    """Há rota a menos de NEAR metros de p, a no máximo ~35 graus da direção da rua?"""
    for a, b in routes:
        dx, dy = b[0] - a[0], b[1] - a[1]
        n = math.hypot(dx, dy)
        if not n or abs(dx * direction[0] + dy * direction[1]) / n < 0.82:
            continue
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / n ** 2))
        if math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= NEAR:
            return True
    return False


def rails(streets, routes):
    """Pedaços (em lon/lat) dos trechos de rua que têm bonde."""
    for line in streets:
        run = []
        for a, b in zip(line, line[1:]):
            am, bm = to_m(a), to_m(b)
            length = math.dist(am, bm)
            if not length:
                continue
            direction = ((bm[0] - am[0]) / length, (bm[1] - am[1]) / length)
            n = max(1, round(length / STEP))
            for i in range(n):
                t0, t1 = i / n, (i + 1) / n
                mid = [am[k] + (bm[k] - am[k]) * (t0 + t1) / 2 for k in (0, 1)]
                if near(mid, direction, routes):
                    end = lambda t: [round(a[k] + (b[k] - a[k]) * t, 7) for k in (0, 1)]
                    if not run:
                        run = [end(t0)]
                    run.append(end(t1))
                else:
                    if len(run) > 3:  # pedaço menor que ~15 m é só um cruzamento
                        yield run
                    run = []
        if len(run) > 3:
            yield run


# as rotas de 1914 não passam aqui, mas os trilhos aparecem na foto
PHOTOGRAPHED = {"Rua Libero Badaro"}  # Guilherme Gaensly, c. 1920


def named(names):
    for f in json.loads((DATA / "pauliceia-ruas-1930.geojson").read_text(encoding="utf-8"))["features"]:
        g = f["geometry"]
        if f["properties"].get("name") in names:
            yield from ([g["coordinates"]] if g["type"] == "LineString" else g["coordinates"])


def self_check():
    street = [[-46.6345, -23.5475], [-46.6335, -23.5475]]  # ~100 m, leste-oeste
    parallel = [(to_m((-46.6345, -23.54756)), to_m((-46.6335, -23.54756)))]
    crossing = [(to_m((-46.634, -23.547)), to_m((-46.634, -23.548)))]
    assert len(list(rails([street], parallel))) == 1
    assert not list(rails([street], crossing))


def main():
    routes = [(to_m(a), to_m(b)) for line in lines("pauliceia-1930.geojson") for a, b in zip(line, line[1:])]
    found = list(rails(lines("pauliceia-ruas-1930.geojson"), routes))
    assert found, "nenhum trecho com bonde: os dados mudaram"
    seen = list(named(PHOTOGRAPHED))
    assert seen, "rua fotografada não encontrada"
    found += seen
    feature = {"type": "Feature", "properties": {}, "geometry": {"type": "MultiLineString", "coordinates": found}}
    (DATA / "trilhos-1930.geojson").write_text(json.dumps(feature), encoding="utf-8")
    print(len(found), "pedaços de trilho")


self_check()
main()
