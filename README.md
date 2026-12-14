# Máquina do Tempo Urbana — protótipo

Protótipo de teste: o Triângulo Histórico (São Paulo) em 1862, 1930 e hoje, com selos de confiança por elemento.

Site: https://barthgg.github.io/maquina-do-tempo-urbana/

**Aviso:** reconstruções sem revisão humana. Contornos de 1930 foram extraídos por máquina ou traçados pelo Claude; os volumes de 1862 têm medidas escolhidas, não medidas.

## Dados e créditos

- Prédios atuais e posição do Colégio: © OpenStreetMap contributors. `data/elements.geojson`, `data/osm-buildings.json` e `data/colegio-1862.geojson` são bases derivadas, sob [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- 1930: mapa SARA Brasil, via WMS do GeoSampa (Prefeitura de São Paulo). `data/sara-1930.geojson` é derivado dele.
- Foto de 1862: Militão Augusto de Azevedo, Arquivo Histórico Municipal de São Paulo, domínio público, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Milit%C3%A3o_Augusto_de_Azevedo_-_Igreja_e_Convento_do_Col%C3%A9gio,_1862.jpg).
- Mapa: [MapLibre GL JS](https://maplibre.org/).
- Planta de 1868 (WMS), ruas de 1930 e igrejas do mapa de 1881: [Projeto Pauliceia 2.0](https://pauliceia.unifesp.br) (UNIFESP, INPE, Arquivo Público do Estado de São Paulo, Emory University), sob [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Os arquivos `data/pauliceia-*.geojson` são derivados (recorte e seleção) e ficam sob a mesma licença. Gerados por `tools/fetch_pauliceia.py`.
