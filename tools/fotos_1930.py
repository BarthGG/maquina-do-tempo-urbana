"""Baixa as fotos de época (domínio público, Wikimedia Commons) usadas nas fichas de 1930: img/1930/."""
import io, json, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "img" / "1930"
UA = {"User-Agent": "AureenOdysseyPrototype/0.1"}
PHOTOS = {
    "sao-bento": "Largo de sao bento 1268848842.jpg",
    "rua-xv": "Rua XV de Novembro, São Paulo - 1920.jpg",
    "libero": "Guilherme Gaensly - Libero Badaró, sentido Praça do Patriarca, c. 1920.jpg",
    "anhangabau": "Guilherme Gaensly - Vale do Anhangabaú.jpg",
    "se-1915": "Casas Pernambucanas no Largo da Sé em São Paulo, 1915.jpg",
    "se-1932": "Manifestação Paulistas 32 Praça da Sé.jpg",
    "prates": "Palacete Prates visto da Rua Libero Badaro.jpg",
    "sampaio": "Palacete Anchieta e Edifício Sampaio Moreira.jpg",
    "teatro": "Vista do centro da cidade de São Paulo (SP), early 20th century 01.tif",
    "martinelli": "Clube Comercial e Palacete Prates, 1931.jpg",
}

def get(url):
    for _ in range(6):
        time.sleep(2)
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(int(e.headers.get("Retry-After", 30)))
    raise RuntimeError("429 repetido: " + url)

OUT.mkdir(parents=True, exist_ok=True)
for name, title in PHOTOS.items():
    target = OUT / f"{name}.jpg"
    if target.exists():
        continue
    query = urllib.parse.urlencode({"action": "query", "format": "json", "titles": "File:" + title,
                                    "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": 960})
    page = next(iter(json.loads(get("https://commons.wikimedia.org/w/api.php?" + query))["query"]["pages"].values()))
    info = page["imageinfo"][0]
    assert "public domain" in info["extmetadata"]["LicenseShortName"]["value"].lower(), title
    image = Image.open(io.BytesIO(get(info["thumburl"]))).convert("RGB")
    image.thumbnail((960, 960))
    image.save(target, quality=80, optimize=True, progressive=True)
    print(name, image.size, target.stat().st_size // 1024, "KB", info["descriptionurl"])
