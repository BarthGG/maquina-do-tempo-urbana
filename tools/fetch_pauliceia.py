"""Baixa do Pauliceia 2.0 (CC BY-SA 4.0) as ruas de 1930 e as igrejas e os rios do mapa de 1881.

Os arquivos ficam separados dos dados do OSM (ODbL) e do GeoSampa: licenças diferentes.
Uso: python tools/fetch_pauliceia.py
"""
import json
import pathlib
import urllib.parse
import urllib.request

WFS = "https://pauliceia.unifesp.br/geoserver/ows"
BBOX = "-46.6390,-23.5515,-46.6300,-23.5425"  # mesmo recorte do vectorize_sara.py
DATA = pathlib.Path(__file__).resolve().parent.parent / "data"
SOURCE = "Projeto Pauliceia 2.0 (CC BY-SA 4.0), camada "

# Só entram igrejas com fundação datada até 1862 na camada igrejas_no_xix.
# nome no mapa de 1881 -> (nome exibido, ano de fundação em igrejas_no_xix, camada do contorno)
# A Igreja do Colégio fica de fora: já tem volume próprio (colegio_1862.py).
MAIN = "igrejas_de_sao_paulo_1881"
CHURCHES = {
    "Igreja da Se": ("Igreja da Sé", 1598, MAIN),
    "Igreja de Sao Bento": ("Igreja e Mosteiro de São Bento", 1598, MAIN),
    "Igreja de Sao Francisco": ("Igreja de São Francisco", 1647, MAIN),
    "Igreja de Santo Antonio": ("Igreja de Santo Antônio", 1592, MAIN),
    "Igreja de Sao Pedro": ("Igreja de São Pedro", 1750, MAIN),
    "Igreja do Rozario": ("Igreja do Rosário", 1728, MAIN),
    "Convento do Carmo": ("Convento do Carmo", 1591,
                          "correspondencia_historica_edificios_publicos_1881"),
}


def fetch(layer):
    query = urllib.parse.urlencode({
        "service": "WFS", "version": "1.0.0", "request": "GetFeature",
        "typeName": "pauliceia:" + layer, "outputFormat": "application/json",
        "srsName": "EPSG:4326", "bbox": BBOX + ",EPSG:4326",
    })
    # o servidor recusa o User-Agent padrão do Python
    req = urllib.request.Request(WFS + "?" + query,
                                 headers={"User-Agent": "AureenOdysseyPrototype/0.1"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        features = json.load(resp)["features"]
    assert features, "camada vazia: " + layer
    return features


def save(name, features):
    collection = {"type": "FeatureCollection", "features": features}
    (DATA / name).write_text(json.dumps(collection, ensure_ascii=False,
                                        separators=(",", ":")), encoding="utf-8")
    print(name, len(features))


def street_name(name):
    if not name:
        return "Rua sem nome no dado"
    particles = {"de", "da", "do", "dos", "das", "e"}
    return " ".join(w if w in particles else w.capitalize() for w in name.lower().split())


assert street_name("rua quinze de novembro") == "Rua Quinze de Novembro"


def feature(geometry, **props):
    return {"type": "Feature", "geometry": geometry, "properties": props}


streets = [
    feature(f["geometry"], name=street_name(f["properties"]["name"]),
            footprint_seal="Inferido", source=SOURCE + "tb_street (ruas, 1930–1940)")
    for f in fetch("tb_street")
]
save("pauliceia-ruas-1930.geojson", streets)

churches = []
for layer in sorted({c[2] for c in CHURCHES.values()}):
    for f in fetch(layer):
        key = f["properties"]["nome"]
        if key in CHURCHES and CHURCHES[key][2] == layer:
            name, founded, _ = CHURCHES[key]
            churches.append(feature(
                f["geometry"], name=name, height=12, footprint_seal="Inferido",
                height_seal="Típico",
                source=f"{SOURCE}{layer}: contorno do mapa de 1881; fundação em "
                       f"{founded} (camada igrejas_no_xix)"))
assert len(churches) == len(CHURCHES), [c["properties"]["name"] for c in churches]
save("pauliceia-igrejas-1881.geojson", churches)

save("pauliceia-agua-1881.geojson", [
    feature(f["geometry"], name="Curso d'água", footprint_seal="Especulativo",
            source=SOURCE + "hidrografia_1881 (mapa de 1881, usado como aproximação para 1500)")
    for f in fetch("hidrografia_1881")
])

