"""v8 (26/11/2026): os dois Reels aprovados (v7 + família, coberta fazendo sombra, trepadeira, planta baixa e efeitos sonoros). Modelo para os próximos: copie para a pasta do mês e troque roteiro, voz e planos.

Rodar de dentro de _privado/criativos/2026-11:
  python3 ../../../.claude/skills/gd-video-reels/modelos/v8_2026-11.py [a|b|todos] [--resumo]
--resumo só imprime páginas e desenhos com os tempos (para acertar os cortes antes de renderizar, ~5 min cada).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "motor"))
from reels_voz import criativo  # noqa: E402

V = Path("drive2/voz")
G = Path("drive2/garagem")
REY = next(G.glob("15YhF*.mov"), G / "15YhF.mov")     # garagem no sol forte
VIGAS = next(G.glob("1ZL9q*.mov"), G / "1ZL9q.mov")   # vigas contra o céu, sem gente

# Texto da voz no ElevenLabs (o que está aqui é a LEGENDA, com a grafia certa).
ROTEIRO_A = [  # "Seu quintal pega sol o dia inteiro? ..." — voz-thiago-1.mp3, 20,4 s
    "Seu@sol+1 quintal | pega *sol*", "o dia | *inteiro?*",
    "Uma@cobre *coberta* | em *massaranduba*", "*resolve* isso.",
    "É@madeira+2 *madeira* | de lei,", "*firme,*", "*resistente*", "e@planta *bonita* | por muitos anos.",
    "A@projeto *Grand* *Design*", "projeta | e *instala*", "sob *medida,*",
    "aqui@mapa na região | de *Fortaleza,*", "do primeiro *pilar*@coberta", "à última@telhado *telha.*",
    "Chama a gente | no *WhatsApp*@whats", "e pede seu | *orçamento.*",
]
PLANOS_A = [   # (bruto, início no bruto, corte em) — corte sempre no fim de frase
    (REY, 2.0, 2.82),               # quintal no sol
    (V / "l4_513.mov", 0.0, 5.36),  # coberta em massaranduba
    (V / "l4_511.mov", 0.3, 7.44),  # madeira de lei, firme: coberta e palmeira
    (V / "l4_510.mov", 8.0, 10.62), # resistente e bonita: rede debaixo da coberta
    (VIGAS, 6.0, 12.77),            # projeta e instala: vigas no céu
    (V / "l3_458.mov", 1.0, 15.38), # sob medida, varanda com plantas
    (V / "l4_498.mov", 9.0, 17.92), # do primeiro pilar à última telha
    (V / "l3_460.mov", 0.5, 21.6),  # chama no WhatsApp: varanda pronta (+1,2 s de logo)
]

ROTEIRO_B = [  # "Sabe aquela área da casa que ninguém usa por causa do sol? ..." — voz-thiago-2.mp3, 19,2 s
    "Sabe@sol+2 aquela | *área* da casa", "que *ninguém* usa", "por causa | do *sol?*",
    "Com@cobre uma *coberta* | em *massaranduba,*", "ela@familia vira o | lugar *preferido*", "da *família.*",
    "*Madeira*@madeira+2 de lei,", "*telha* e *acabamento*", "feitos para | *durar.*",
    "A@coberta *Grand* *Design*", "faz do *projeto* | à *instalação,*@telhado",
    "aqui@mapa na região | de *Fortaleza.*", "Chama a gente | no *WhatsApp*@whats", "e pede seu | *orçamento.*",
]
PLANOS_B = [
    (REY, 1.5, 3.82),
    (V / "l4_297.mov", 0.2, 5.58),
    (V / "l4_511.mov", 6.5, 8.24),
    (V / "l4_513.mov", 1.0, 9.84),
    (V / "l3_460.mov", 0.5, 12.08),
    (VIGAS, 6.0, 14.91),
    (V / "l4_511.mov", 0.3, 16.72),
    (V / "l4_498.mov", 9.0, 20.4),
]

if __name__ == "__main__":
    alvo = sys.argv[1] if len(sys.argv) > 1 else "todos"
    so = "--resumo" in sys.argv
    if alvo in ("a", "todos"):
        criativo("v8-A", ROTEIRO_A, PLANOS_A, "voz-thiago-1.mp3", so_resumo=so)
    if alvo in ("b", "todos"):
        criativo("v8-B", ROTEIRO_B, PLANOS_B, "voz-thiago-2.mp3", so_resumo=so)
