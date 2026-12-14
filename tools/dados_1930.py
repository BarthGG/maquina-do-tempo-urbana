"""Endereços e linhas de bonde em torno de 1930, do Pauliceia 2.0 (CC BY-SA 4.0): data/pauliceia-1930.geojson.

Só entram camadas de comércio, cultura, imprensa e transporte. Camadas que citam pessoas em crimes,
prostituição, mortes ou despejos ficam de fora de propósito.
"""
import json, re, urllib.parse, urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "pauliceia-1930.geojson"
BBOX = "-46.6395,-23.5520,-46.6300,-23.5425"
UA = {"User-Agent": "AureenOdysseyPrototype/0.1"}
# camada: categoria mostrada no app
LAYERS = {
    "bancos_na_regiao_central_no_inicio_do_seculo_xx": "Banco",
    "salas_de_cinema_1895_a_1931": "Cinema",
    "redacoes_de_jornais_entre_1900_e_1920": "Jornal",
    "redacoes_de_jornais_paulistas_entre_1900_e_1915": "Jornal",
    "jornais_franceses_entre_os_seculos_xix_e_xx": "Jornal",
    "versao_complementar_imprensa_negra_paulista": "Imprensa negra",
    "livrarias_urbanas": "Livraria",
    "hoteis_e_casas_de_pensao_1880_a_1930": "Hotel ou pensão",
    "farmacias_do_ano_de_1920_em_sao_paulo": "Farmácia",
    "farmacias_de_1918": "Farmácia",
    "associacoes": "Associação",
    "enderecos_conhecidos": "Endereço público",
    "locais_publicos": "Endereço público",
    "vestuario_feminino": "Loja",
    "circos": "Circo",
}
TRAMS = "linhas_de_bonde_1914"
YEARS = range(1915, 1936)

def wfs(layer):
    url = "https://pauliceia.unifesp.br/geoserver/ows?" + urllib.parse.urlencode({
        "service": "WFS", "version": "1.0.0", "request": "GetFeature", "typeName": "pauliceia:" + layer,
        "outputFormat": "application/json", "srsName": "EPSG:4326", "bbox": BBOX + ",EPSG:4326"})
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90))["features"]

def text(value):
    value = str(value or "").strip()
    try:
        value = value.encode("latin1").decode("utf-8")  # alguns campos vêm com acentos trocados
    except UnicodeError:
        pass
    return "" if value.lower() in ("none", "s/i", "null") else value

def year(value):
    found = re.search(r"(18|19)\d\d", str(value or ""))
    return int(found.group()) if found else None

def first(props, *keys):
    return next((text(props[k]) for k in keys if text(props.get(k))), "")

def when(props):
    """(ano a mostrar) se o registro vale para perto de 1930; senão None."""
    start = year(first(props, "ano_de_a", "ano_inicia", "inaugura"))
    end = year(first(props, "ano_de_f", "ano_final", "ano_fina", "funcioname"))
    if start and end and start <= 1930 <= end:
        return f"{start}–{end}"
    single = year(first(props, "ano", "data", "periodo")) or start
    return str(single) if single in YEARS else None

features, seen = [], set()
for layer, category in LAYERS.items():
    for f in wfs(layer):
        p = f["properties"]
        date = when(p)
        name = first(p, "nome", "nome_d", "local", "estabele", "orgao", "circo", "nome_da")
        if not date or not name or not f["geometry"]:
            continue
        key = (category, name.lower())
        if key in seen:
            continue
        seen.add(key)
        street = first(p, "logradou", "logradouro", "rua", "endereco", "end", "nome_da")
        number = first(p, "numero", "nro", "numero_d")
        coords = f["geometry"]["coordinates"]
        while isinstance(coords[0], list):
            coords = coords[0]
        features.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": coords[:2]}, "properties": {
            "name": name, "kind": category, "date": date,
            "address": " ".join(x for x in (street if street != name else "", number) if x),
            "source": first(p, "fonte", "referenc", "doc", "acervo"), "layer": layer}})

for f in wfs(TRAMS):
    p = f["properties"]
    features.append({"type": "Feature", "geometry": f["geometry"], "properties": {
        "name": "Bonde: linha " + text(p.get("linha")), "kind": "Bonde",
        "date": f"{year(p.get('inicio'))}–{year(p.get('fim'))}", "address": text(p.get("itinerario"))[:200],
        "source": text(p.get("fonte")), "layer": TRAMS}})

assert sum(f["geometry"]["type"] == "Point" for f in features) >= 10, "Pauliceia devolveu poucos pontos"
OUT.write_text(json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False), encoding="utf-8")
from collections import Counter
print(len(features), Counter(f["properties"]["kind"] for f in features))
for f in features[:12]:
    print(f["properties"]["kind"], "|", f["properties"]["name"][:40], "|", f["properties"]["date"], "|", f["properties"]["address"][:30], "|", f["properties"]["source"][:30], f["geometry"]["type"])
