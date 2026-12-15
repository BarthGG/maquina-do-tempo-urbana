# Kit 3D da Rua 15 (Fase 2)

`build_kit.py` gera `../modelos/kit-1930.glb` sem interface. Não há `.blend` à mão; tudo sai do script.

```powershell
& "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b --python-exit-code 1 --python blender/build_kit.py
```

- Blender 4.5 LTS (o prompt pedia a 5.2 LTS, que não existe no winget; 4.5 é a LTS instalável).
- 1 unidade = 1 m. x ao longo da fachada, z para cima, a rua em -Y do Blender (+Z no glTF, que o app lê como "para fora da parede"). Origem na base, encostada na parede.
- Cada peça sai como objetos `<peca>__<material>`, um por material. O app lê os nomes (`caminhar.js`, `loadKit`) e junta tudo por material, sem criar chamadas de desenho novas.
- Sem texturas: só geometria e materiais simples. Por isso não há KTX2 nem bake de normal/oclusão ainda, e o Meshopt não compensa (arquivo de 150 KB, 20 KB com gzip; o decodificador custaria quase o mesmo).
- `npm install` aqui instala o `gltf-transform` (só para inspecionar o `.glb`: `npx gltf-transform inspect ../modelos/kit-1930.glb`).
- Se o `.glb` não carregar, o app usa as peças procedurais de antes. `?sem-kit` força isso, para comparar.
