"""Kit de peças da Rua 15 (Fase 2): gera modelos/kit-1930.glb sem interface.

    "C:/Program Files/Blender Foundation/Blender 4.5/blender.exe" -b --python-exit-code 1 --python blender/build_kit.py

Convenção (1 unidade = 1 m): x ao longo da fachada, z para cima, a rua fica em -Y do Blender
(vira +Z do glTF, que o app lê como "para fora da parede"). Origem na base, encostada na parede.
Cada peça sai como objetos "<peca>__<material>", um por material, para o app juntar tudo por material.
Tudo é gerado aqui; não há .blend à mão.
"""
import math
import os
import bmesh
import bpy

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "modelos", "kit-1930.glb")

MATERIAIS = {  # cor, rugosidade, metálico
    "pedra": ((0.85, 0.80, 0.70), 0.85, 0.0),
    "madeira": ((0.29, 0.20, 0.13), 0.6, 0.0),
    "vidro": ((0.11, 0.17, 0.21), 0.08, 0.0),
    "ferro": ((0.10, 0.10, 0.10), 0.45, 0.7),
    "latao": ((0.69, 0.55, 0.23), 0.35, 0.85),
    "granito": ((0.55, 0.53, 0.48), 0.75, 0.0),
    "persiana": ((0.43, 0.50, 0.38), 0.7, 0.0),
    "feltro": ((0.20, 0.17, 0.15), 0.9, 0.0),
    "tecido_a": ((0.48, 0.18, 0.15), 0.9, 0.0),
    "tecido_b": ((0.18, 0.36, 0.29), 0.9, 0.0),
    "frasco": ((0.23, 0.42, 0.33), 0.12, 0.0),
    "papel": ((0.91, 0.87, 0.75), 0.85, 0.0),
    "palha": ((0.85, 0.79, 0.63), 0.9, 0.0),
}


class Peca:
    """Acumula caixas e cilindros por material; 'fora' é a distância à parede, positiva para a rua."""

    def __init__(self, nome):
        self.nome, self.malhas = nome, {}

    def _bm(self, material):
        return self.malhas.setdefault(material, bmesh.new())

    def caixa(self, material, x0, x1, f0, f1, z0, z1):
        bm = self._bm(material)
        v = [bm.verts.new((x, -f, z)) for z in (z0, z1) for f in (f0, f1) for x in (x0, x1)]
        for quad in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            bm.faces.new([v[i] for i in quad]).normal_update()

    def cilindro(self, material, x, f, z0, z1, raio, lados=10, raio_topo=None):
        bm = self._bm(material)
        topo = raio if raio_topo is None else raio_topo
        base = [bm.verts.new((x + raio * math.cos(a), -(f + raio * math.sin(a)), z0)) for a in [2 * math.pi * i / lados for i in range(lados)]]
        cima = [bm.verts.new((x + topo * math.cos(a), -(f + topo * math.sin(a)), z1)) for a in [2 * math.pi * i / lados for i in range(lados)]]
        for i in range(lados):
            j = (i + 1) % lados
            bm.faces.new((base[i], base[j], cima[j], cima[i]))
        bm.faces.new(base[::-1])
        bm.faces.new(cima)

    def arco(self, material, x, z, raio, espessura, f0, f1, passos=10):
        """Meia-argola (verga em arco): da esquerda, por cima, até a direita."""
        bm = self._bm(material)
        for i in range(passos):
            a0, a1 = math.pi * (1 - i / passos), math.pi * (1 - (i + 1) / passos)
            pts = [(raio + espessura, a0), (raio + espessura, a1), (raio, a1), (raio, a0)]
            v = [[bm.verts.new((x + r * math.cos(a), -f, z + r * math.sin(a))) for r, a in pts] for f in (f0, f1)]
            near, far = v
            for quad in ((0, 1, 2, 3),):
                bm.faces.new([far[k] for k in quad])
                bm.faces.new([near[k] for k in reversed(quad)])
            for k in range(4):
                bm.faces.new((near[k], near[(k + 1) % 4], far[(k + 1) % 4], far[k]))

    def objetos(self):
        saida = []
        for material, bm in self.malhas.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            malha = bpy.data.meshes.new(f"{self.nome}__{material}")
            uv = bm.loops.layers.uv.new("UVMap")
            for face in bm.faces:  # projeção em caixa: o eixo dominante da normal escolhe o plano
                n = face.normal
                eixo = max(range(3), key=lambda i: abs(n[i]))
                for loop in face.loops:
                    p = loop.vert.co
                    loop[uv].uv = [(p.y, p.z), (p.x, p.z), (p.x, p.y)][eixo]
            bm.to_mesh(malha)
            bm.free()
            malha.materials.append(bpy.data.materials[material])
            objeto = bpy.data.objects.new(malha.name, malha)
            bpy.context.scene.collection.objects.link(objeto)
            saida.append(objeto)
        return saida


def materiais():
    for nome, (cor, rugosidade, metalico) in MATERIAIS.items():
        m = bpy.data.materials.new(nome)
        m.use_nodes = True
        p = m.node_tree.nodes["Principled BSDF"]
        p.inputs["Base Color"].default_value = (*cor, 1)
        p.inputs["Roughness"].default_value = rugosidade
        p.inputs["Metallic"].default_value = metalico


# ---------------------------------------------------------------- peças
def janela(arco):
    """Abertura de 1,2 x 2,2 m (a pintada na textura da fachada fica sob ela): batentes, caixilho e vidro."""
    p = Peca("janela_arco" if arco else "janela_reta")
    w, h = 0.6, 2.2                      # meia largura da abertura e altura
    topo = h - w if arco else h          # onde começa a curva
    p.caixa("pedra", -w - 0.16, w + 0.16, 0, 0.3, -0.16, -0.02)            # peitoril
    p.caixa("pedra", -w - 0.14, -w, 0, 0.12, 0, topo)                      # ombreiras
    p.caixa("pedra", w, w + 0.14, 0, 0.12, 0, topo)
    if arco:
        p.arco("pedra", 0, topo, w, 0.14, 0, 0.12, 12)
        p.caixa("pedra", -0.07, 0.07, 0, 0.16, h + 0.14, h + 0.26)         # fecho do arco
    else:
        p.caixa("pedra", -w - 0.2, w + 0.2, 0, 0.2, h, h + 0.17)           # verga
        p.caixa("pedra", -w - 0.26, w + 0.26, 0, 0.3, h + 0.17, h + 0.26)  # cornijinha
    p.caixa("vidro", -w, w, 0.03, 0.045, 0.04, h - 0.04)
    p.caixa("madeira", -w, w, 0.02, 0.08, 0, 0.07)                         # caixilho
    p.caixa("madeira", -w, -w + 0.06, 0.02, 0.08, 0, topo)
    p.caixa("madeira", w - 0.06, w, 0.02, 0.08, 0, topo)
    p.caixa("madeira", -0.025, 0.025, 0.02, 0.09, 0.07, h - 0.1)           # montante
    p.caixa("madeira", -w, w, 0.02, 0.09, h * 0.62, h * 0.62 + 0.05)       # travessa
    if arco:
        p.arco("madeira", 0, topo, w - 0.06, 0.06, 0.02, 0.08, 12)
    else:
        p.caixa("madeira", -w, w, 0.02, 0.08, h - 0.07, h)
    return p


def persianas():
    """Par de folhas abertas contra a parede, com venezianas; as cores vêm do app."""
    p = Peca("persianas")
    for lado in (-1, 1):
        x0, x1 = sorted((lado * 0.76, lado * 1.22))
        p.caixa("persiana", x0, x1, 0, 0.035, 0.1, 2.1)
        z = 0.2
        while z < 2.0:
            p.caixa("persiana", x0 + 0.04, x1 - 0.04, 0.035, 0.06, z, z + 0.05)
            z += 0.13
    return p


def sacada():
    """Um vão (3,5 m) de sacada: laje de pedra, balaústres e corrimão de ferro."""
    p = Peca("sacada")
    p.caixa("pedra", -1.75, 1.75, 0, 0.7, 0, 0.14)
    p.caixa("pedra", -1.75, 1.75, 0, 0.7, -0.06, 0)
    p.caixa("ferro", -1.75, 1.75, 0.66, 0.7, 0.9, 0.96)                    # corrimão
    p.caixa("ferro", -1.75, 1.75, 0.66, 0.7, 0.14, 0.2)                    # base
    x = -1.7
    while x < 1.75:
        p.caixa("ferro", x, x + 0.025, 0.665, 0.695, 0.2, 0.9)
        x += 0.13
    for x in (-1.75, 1.75 - 0.05):                                         # montantes das pontas
        p.caixa("ferro", x, x + 0.05, 0.64, 0.72, 0.14, 0.96)
    for lado in (-1, 1):                                                   # mãos-francesas sob a laje
        p.caixa("pedra", lado * 1.2 - 0.06, lado * 1.2 + 0.06, 0, 0.55, -0.34, -0.06)
    return p


def moldura_vitrine():
    """Caixilho de latão e madeira da vitrine (abertura de 3,18 x 2,7 m, 0,4 m acima do chão)."""
    p = Peca("vitrine_moldura")
    w, h = 1.59, 2.7
    p.caixa("granito", -w - 0.1, w + 0.1, 0, 0.3, 0, 0.4)                  # soco
    p.caixa("latao", -w, w, 0, 0.1, 0.4, 0.46)                             # peitoril
    p.caixa("madeira", -w, w, 0, 0.1, 0.4 + h - 0.12, 0.4 + h)             # travessa
    for x in (-w, w - 0.08):
        p.caixa("madeira", x, x + 0.08, 0, 0.1, 0.4, 0.4 + h)
    for x in (-0.55, 0.55):                                               # divisões do vidro
        p.caixa("madeira", x - 0.025, x + 0.025, 0.02, 0.08, 0.46, 0.4 + h - 0.12)
    p.caixa("pedra", -w - 0.12, w + 0.12, 0, 0.26, 0.4 + h, 0.4 + h + 0.14)  # verga
    return p


def pilastra():
    """Pilastra do térreo ao primeiro andar: base, fuste canelado e capitel (altura 4,3 m)."""
    p = Peca("pilastra")
    p.caixa("pedra", -0.2, 0.2, 0, 0.3, 0, 0.35)
    p.caixa("pedra", -0.17, 0.17, 0, 0.26, 0.35, 3.9)
    for x in (-0.1, 0, 0.1):                                               # caneluras: ressaltos finos
        p.caixa("pedra", x - 0.02, x + 0.02, 0.26, 0.285, 0.45, 3.8)
    p.caixa("pedra", -0.22, 0.22, 0, 0.32, 3.9, 4.1)
    p.caixa("pedra", -0.26, 0.26, 0, 0.36, 4.1, 4.3)
    return p


def poste():
    """Poste de ferro com lampião (altura 5,2 m); a origem fica no pé, no eixo."""
    p = Peca("poste")
    p.cilindro("ferro", 0, 0, 0, 0.35, 0.2, 8, 0.15)
    p.cilindro("ferro", 0, 0, 0.35, 0.5, 0.15, 8, 0.11)
    p.cilindro("ferro", 0, 0, 0.5, 4.5, 0.11, 10, 0.06)
    p.cilindro("ferro", 0, 0, 4.5, 4.58, 0.22, 10)
    p.cilindro("latao", 0, 0, 1.1, 1.18, 0.14, 10)
    p.cilindro("vidro", 0, 0, 4.58, 5.0, 0.16, 8, 0.2)
    p.cilindro("ferro", 0, 0, 5.0, 5.06, 0.25, 8)
    p.cilindro("ferro", 0, 0, 5.06, 5.3, 0.25, 8, 0.03)
    return p


def guia():
    """Trecho de 2 m de meio-fio de granito com a quina chanfrada; o 'fora' é a face da rua."""
    p = Peca("guia")
    p.caixa("granito", -1, 1, 0, 0.2, 0, 0.16)
    p.caixa("granito", -1, 1, 0.2, 0.26, 0, 0.1)                           # chanfro para a sarjeta
    return p


def bueiro():
    """Boca de lobo de ferro (grelha 0,9 x 0,45 m) sobre moldura de granito."""
    p = Peca("bueiro")
    p.caixa("granito", -0.5, 0.5, 0, 0.55, 0, 0.05)
    p.caixa("ferro", -0.45, 0.45, 0.04, 0.51, 0, 0.065)
    x = -0.42
    while x < 0.45:
        p.caixa("vidro", x, x + 0.04, 0.07, 0.48, 0.05, 0.07)              # vão escuro entre as barras
        x += 0.1
    return p


# ---------------------------------------------------------------- mercadoria das vitrines
# A vitrine fica recuada: o fundo (foto) está a 0,5 m da fachada; a mercadoria ocupa os 0,4 m da frente.
def balcao(p):
    p.caixa("madeira", -1.5, 1.5, -0.48, -0.08, 0.4, 0.88)      # balcão
    p.caixa("madeira", -1.5, 1.5, -0.48, -0.2, 1.7, 1.74)       # prateleira alta


def vitrine_chapeus():
    p = Peca("vitrine_chapeus")
    balcao(p)
    for z in (0.88, 1.74):
        for i in range(6):
            x = -1.25 + i * 0.5
            p.cilindro("feltro", x, -0.3, z, z + 0.01, 0.17, 12)        # aba
            p.cilindro("feltro", x, -0.3, z + 0.01, z + 0.12, 0.09, 10, 0.08)  # copa
            p.cilindro("papel", x, -0.3, z + 0.03, z + 0.05, 0.092, 10)  # fita
    return p


def vitrine_tecidos():
    p = Peca("vitrine_tecidos")
    balcao(p)
    for i in range(7):
        x = -1.3 + i * 0.43
        p.cilindro("tecido_a" if i % 2 else "tecido_b", x, -0.3, 0.88, 1.36, 0.1, 10)
    for i in range(5):
        x = -1.2 + i * 0.6
        p.caixa("tecido_b" if i % 2 else "tecido_a", x, x + 0.4, -0.42, -0.2, 1.74, 1.9)
        p.caixa("papel", x + 0.05, x + 0.35, -0.4, -0.22, 1.9, 1.96)
    return p


def vitrine_frascos():
    p = Peca("vitrine_frascos")
    balcao(p)
    for z in (0.88, 1.74):
        for i in range(16):
            x = -1.4 + i * 0.185
            for fila in (-0.22, -0.38):
                p.cilindro("frasco", x, fila, z, z + 0.2, 0.05, 8)
                p.cilindro("papel", x, fila, z + 0.2, z + 0.26, 0.025, 6)
    return p


def vitrine_livros():
    p = Peca("vitrine_livros")
    balcao(p)
    for z in (0.88, 1.74):
        for i in range(20):
            x = -1.4 + i * 0.14
            alto = 0.26 + 0.04 * (i % 3)
            p.caixa(("tecido_a", "tecido_b", "madeira", "papel")[i % 4], x, x + 0.11, -0.44, -0.2, z, z + alto)
    return p


def vitrine_caixas():
    p = Peca("vitrine_caixas")
    balcao(p)
    for i in range(6):
        x = -1.3 + i * 0.5
        p.caixa(("tecido_a", "papel", "tecido_b")[i % 3], x, x + 0.36, -0.44, -0.16, 0.88, 1.06)
        p.caixa(("papel", "tecido_b", "tecido_a")[i % 3], x + 0.04, x + 0.32, -0.4, -0.2, 1.06, 1.2)
    for i in range(4):
        x = -1.0 + i * 0.7
        p.caixa("feltro" if i % 2 else "madeira", x, x + 0.45, -0.44, -0.24, 1.74, 1.92)
    return p


# ---------------------------------------------------------------- pessoas
def palheta():
    """Chapéu de palha (palheta) para as pessoas do modo caminhar, nas coordenadas da figura (origem nos pés, copa a 1,73 m).
    Um só material: a cor vem de cada pessoa; a fita escura é outra peça, desenhada pelo app."""
    p = Peca("palheta")
    p.cilindro("palha", 0, 0, 1.73, 1.738, 0.18, 20, 0.18)           # aba reta
    p.cilindro("palha", 0, 0, 1.738, 1.746, 0.18, 20, 0.172)         # borda da aba, levemente grossa
    p.cilindro("palha", 0, 0, 1.746, 1.835, 0.1, 20, 0.097)          # copa baixa de topo chato
    p.cilindro("palha", 0, 0, 1.835, 1.842, 0.092, 20, 0.088)        # quina arredondada do topo
    return p


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materiais()
    objetos = []
    for peca in (janela(False), janela(True), persianas(), sacada(), moldura_vitrine(), pilastra(), poste(), guia(), bueiro(),
                  vitrine_chapeus(), vitrine_tecidos(), vitrine_frascos(), vitrine_livros(), vitrine_caixas(), palheta()):
        objetos += peca.objetos()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=True,
                              export_materials="EXPORT", export_texcoords=True, export_normals=True,
                              export_cameras=False, export_lights=False)
    triangulos = sum(len(o.data.polygons) for o in objetos)
    print(f"kit: {len(objetos)} objetos, {triangulos} polígonos -> {OUT}")


main()
