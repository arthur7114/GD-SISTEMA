"""Legenda animada + desenhos dos Reels da GD.

O texto vem do ROTEIRO (grafia e pontuação certas); o whisper só dá o tempo de cada palavra.
Roteiro = lista de páginas (o que aparece junto na tela):
  "|"            quebra a linha dentro da página
  *palavra*      palavra-chave (serifa itálica grande no estilo editorial)
  palavra@sol    o desenho "sol" entra nessa palavra e fica até o próximo desenho
  palavra@sol+1  idem, mas some no máximo 1 página depois
Desenhos disponíveis (pagina.html, DESENHO): sol, madeira, medida, mapa, coberta, telhado, whats.
O telhado acompanha a coberta (some junto com ela).
"""
import difflib
import json
import re
import subprocess
import unicodedata
from pathlib import Path

AQUI = Path(__file__).parent
# o whisper erra a marca e a grafia; só serve para o tempo
CORRIGE = {"grande": "grand", "exame": "design", "maçaranduba": "massaranduba"}


def norm(s):
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"[^a-z]", "", "".join(c for c in s if unicodedata.category(c) != "Mn"))


def inicios_de_fala(audio):
    """Onde a voz volta depois de cada pausa (silencedetect): é o tempo mais confiável que existe."""
    r = subprocess.run(["ffmpeg", "-i", str(audio), "-af", "silencedetect=noise=-38dB:d=0.08", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    return [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", r)]


def tempos(palavras_json, dtw_json, audio=None):
    """Início de cada palavra falada.
    Medido em 26/11/2026 contra o silencedetect: o segmento do whisper adianta 0,15–0,25 s depois de pausa;
    o DTW chega 0,11 s depois do início real. Usa DTW − 0,11, cola no início de fala quando há um perto
    (frase nova: até 0,3 s; meio de frase: até 0,1 s) e adianta 0,03 s para a palavra já estar visível quando o som chega."""
    seg = [(s["offsets"]["from"] / 1000, s["text"].strip())
           for s in json.load(open(palavras_json))["transcription"] if s["text"].strip()]
    dtw = []
    for s in json.load(open(dtw_json))["transcription"]:
        for tk in s["tokens"]:
            if tk["text"].startswith("[_") or not norm(tk["text"]):
                continue
            if tk["text"].startswith(" ") or not dtw:
                dtw.append(tk["t_dtw"] / 100)
    falas = inicios_de_fala(audio) if audio else []
    out = []
    for i, (t, w) in enumerate(seg):
        if len(dtw) == len(seg):
            t = dtw[i] - 0.11
        # começo de frase (depois de vírgula/ponto) cola no início de fala até 0,3 s; no meio da frase, só até 0,1 s
        janela = 0.3 if i == 0 or seg[i - 1][1].endswith((",", ".", "?", "!")) else 0.1
        perto = [f for f in falas if abs(f - t) <= janela]
        if perto:
            t = min(perto, key=lambda f: abs(f - t))
        out.append((max(0.0, t - 0.03), CORRIGE.get(norm(w), norm(w))))
    for i in range(1, len(out)):   # nunca fora de ordem
        if out[i][0] <= out[i - 1][0]:
            out[i] = (out[i - 1][0] + 0.06, out[i][1])
    return out


def timeline(roteiro, palavras_json, dtw_json, estilo, fim, total=None, audio=None):
    paginas = [[linha.split() for linha in pg.split("|")] for pg in roteiro]
    meus = [w.split("@")[0] for pg in paginas for l in pg for w in l]
    falado = tempos(palavras_json, dtw_json, audio)
    a, b = [norm(w) for w in meus], [w for _, w in falado]
    t = [None] * len(meus)
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        for k in range(i1, i2):
            if j2 > j1:   # igual ou trocado ("Seu" ≈ "Se o"): distribui no trecho falado
                t[k] = falado[j1 + (k - i1) * (j2 - j1) // (i2 - i1)][0]
    for k in range(len(t)):   # palavra sem par: logo depois da anterior
        if t[k] is None:
            t[k] = (t[k - 1] or 0) + 0.15
    saida, graf, k = [], [], 0
    for ip, pg in enumerate(paginas):
        linhas = []
        for l in pg:
            linhas.append([])
            for w in l:
                w, _, tag = w.partition("@")
                if tag:
                    tipo, _, mais = tag.partition("+")
                    graf.append({"tipo": tipo, "t0": round(t[k] - 0.05, 3), "ate": ip + int(mais) if mais else None})
                linhas[-1].append({"txt": w.strip("*"), "t": round(t[k], 3), "enf": w.startswith("*")})
                k += 1
        saida.append({"t0": linhas[0][0]["t"], "linhas": linhas})
    for i, p in enumerate(saida):
        p["t1"] = saida[i + 1]["t0"] if i + 1 < len(saida) else fim
    # cada desenho fica até o próximo entrar (o telhado acompanha a coberta); +N limita
    base = [g for g in graf if g["tipo"] != "telhado"]
    for i, g in enumerate(base):
        prox = base[i + 1]["t0"] if i + 1 < len(base) else (total or fim)
        ate = g.pop("ate")
        g["t1"] = round(min(prox, saida[min(ate, len(saida) - 1)]["t1"]) if ate is not None else prox, 3)
    for g in graf:
        if g["tipo"] == "telhado":
            g.pop("ate")
            g["t1"] = max(b["t1"] for b in base if b["t0"] <= g["t0"])
    return {"estilo": estilo, "paginas": saida, "graficos": graf}


def resumo(tl):
    """Para conferir antes de renderizar: cada página e cada desenho com o tempo na tela."""
    for p in tl["paginas"]:
        print(f"{p['t0']:5.2f}–{p['t1']:5.2f}  " + " / ".join(" ".join(w["txt"] for w in l) for l in p["linhas"]))
    for g in tl["graficos"]:
        print(f"  desenho {g['tipo']:8s} {g['t0']:5.2f}–{g['t1']:5.2f}  ({g['t1'] - g['t0']:.1f} s)")


def quadros(tl, total, pasta):
    """Renderiza a legenda quadro a quadro (PNG transparente) e devolve o padrão para o ffmpeg."""
    pasta = Path(pasta)
    pasta.mkdir(parents=True, exist_ok=True)
    arq = pasta / "timeline.json"
    arq.write_text(json.dumps(tl, ensure_ascii=False))
    subprocess.run(["node", str(AQUI / "render.mjs"), str(arq), str(AQUI / "pagina.html"), str(pasta), str(total)], check=True)
    return pasta / "f%04d.png"
