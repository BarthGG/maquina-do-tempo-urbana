"""OSM (Overpass JSON) -> data/elements.geojson com tempo, fonte e selo por elemento."""
import json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
els = json.load(open(root / "data/osm-buildings.json", encoding="utf-8"))["elements"]

def num(v):
    m = re.match(r"\d+(\.\d+)?", str(v or ""))
    return float(m.group()) if m else None

feats = []
for e in els:
    if e["type"] != "way" or "geometry" not in e:
        continue
    t = e["tags"]
    ring = [[p["lon"], p["lat"]] for p in e["geometry"]]
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    h = num(t.get("height")) or (num(t.get("building:levels")) or 0) * 3.2 or None
    start = re.match(r"\d{4}", t.get("start_date", ""))
    feats.append({
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": [ring]},
        "properties": {
            "id": f"osm-way-{e['id']}",
            "name": t.get("name", ""),
            "start": int(start.group()) if start else None,  # None = data de construção desconhecida
            "height": h or 12,
            "height_seal": "Inferido" if h else "Típico",  # Típico = altura padrão, sem dado do lugar
            "footprint_seal": "Documentado",
            "source": "OpenStreetMap (ODbL), consulta Overpass",
        },
    })
out = root / "data/elements.geojson"
json.dump({"type": "FeatureCollection", "features": feats}, open(out, "w", encoding="utf-8"), ensure_ascii=False)
print(len(feats), "elementos;", sum(f["properties"]["start"] is not None for f in feats), "com data")
