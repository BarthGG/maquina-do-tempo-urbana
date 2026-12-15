# Máquina do Tempo Urbana — protótipo

Protótipo de teste: o Triângulo Histórico (São Paulo) em seis momentos, de 30 milhões de anos atrás até hoje, com selos de confiança por elemento.

Site: https://barthgg.github.io/maquina-do-tempo-urbana/

**Aviso:** reconstruções sem revisão humana. Contornos de 1930 foram extraídos por máquina ou traçados pelo Claude; os volumes de 1862 têm medidas escolhidas, não medidas.

## Dados e créditos

- Prédios atuais e posição do Colégio: © OpenStreetMap contributors. `data/elements.geojson`, `data/osm-buildings.json` e `data/colegio-1862.geojson` são bases derivadas, sob [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- 1930: mapa SARA Brasil, do GeoSampa (Prefeitura de São Paulo), sob [CC BY-SA 4.0](https://prefeitura.sp.gov.br/web/licenciamento/w/licen%C3%A7a-para-uso-de-dados-do-geosampa). `img/sara-1930.jpg` é um recorte e `data/sara-1930.geojson` é derivado dele e das ruas do Pauliceia; ambos ficam sob CC BY-SA 4.0. `img/planta-1868.jpg` é um recorte da camada `pauliceia:1868` (CC BY-SA 4.0). Gerados por `tools/cache_maps.py`.
- Foto de 1862: Militão Augusto de Azevedo, Arquivo Histórico Municipal de São Paulo, domínio público, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Milit%C3%A3o_Augusto_de_Azevedo_-_Igreja_e_Convento_do_Col%C3%A9gio,_1862.jpg).
- Mapa: [MapLibre GL JS](https://maplibre.org/).
- Planta de 1868 (WMS), ruas de 1930 e igrejas do mapa de 1881: [Projeto Pauliceia 2.0](https://pauliceia.unifesp.br) (UNIFESP, INPE, Arquivo Público do Estado de São Paulo, Emory University), sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Os arquivos `data/pauliceia-*.geojson` são derivados (recorte e seleção) e ficam sob a mesma licença. Gerados por `tools/fetch_pauliceia.py`.
- Eras antigas (30 milhões de anos, 20 mil anos, 1500): só texto, uma área aproximada e os rios do mapa de 1881. As fontes aparecem no app, em "O que não sabemos".

## Instalar no celular

O site é um PWA. No Android (Chrome): menu ⋮ → "Instalar app". No iPhone (Safari): Compartilhar → "Adicionar à Tela de Início". Sem internet abrem os dados já guardados; o mapa de fundo de "Hoje" precisa de conexão. Ícones gerados por `tools/make_icons.py`.

## 1930 em 3D

- `cidade3d.js`: casario e marcos em three.js 0.169 (MIT), com texturas desenhadas no próprio código. Fachadas, telhados e alturas são **típicos**, não retratam cada prédio.
- `lugares.js`, `data/lugares-1930.json`: fichas com foto. As fotos (`img/1930/`, `tools/fotos_1930.py`) são de domínio público, no Wikimedia Commons; autor, data e link aparecem em cada ficha.
- `data/pauliceia-1930.geojson` (`tools/dados_1930.py`): endereços de 1915 a 1935 e linhas de bonde, Projeto Pauliceia 2.0 (CC BY-SA 4.0).
- `data/areas-1930.geojson` (`tools/areas_1930.py`): parques, Praça da Sé e Palacetes Prates traçados à mão sobre o SARA.
- Na era 1930: comparação com hoje, legenda com filtro, nomes de ruas como no mapa, vista 2D só com o mapa da época e "ver deste ponto" (ângulo aproximado) nas fotos.
- `data/trilhos-1930.geojson` (`tools/trilhos.py`): rotas de bonde de 1914 (Pauliceia) encaixadas no eixo das ruas. Bondes, carros e pessoas são ilustração (Típico).
- "Comparar com hoje" é uma cortina (segundo mapa só com o que existe hoje); "Ver deste ponto" permite sobrepor a foto com transparência. Em `data/lugares-1930.json`, `view` é olho, altura em metros, direção e inclinação.
- `caminhar.js`: modo caminhar na Rua 15 (cena própria na mesma camada three.js; o traçado vem do SARA e do Pauliceia, o resto é ilustração).
- `tools/alinhar_foto.py`: resolve de uma vez as câmeras das fotos, a planta e a altura dos Palacetes e a do Sampaio Moreira a partir de pontos marcados nelas; as fotos de rua usam só o ponto de fuga (rodar depois de `tools/areas_1930.py` e antes de `tools/parque_foto.py`). Grava também as zonas "vista": o casario que taparia a foto fica escondido só naquela vista. O app mostra a foto inteira no centro, desloca o ponto principal com o padding do mapa e cobre com moldura escura o que fica fora do enquadramento. Sobreposição em seis vistas; ficam sem Martinelli (foto posterior a 1930), Largo de São Bento (praça não modelada), Sé 1915 e Praça da Sé 1932. Pitch 84: em 85 o MapLibre 5.6 calcula a câmera errada.
- `tools/parque_foto.py`: projeta no chão palmeiras, árvores, canteiros, bancos e postes marcados na foto do Anhangabaú (rodar depois de `tools/alinhar_foto.py`).
