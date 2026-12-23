"""Reels com voz (ElevenLabs) + bruto real + legenda editorial animada + desenhos. Formato aprovado em 26/11/2026.

Rode o script do criativo de dentro da pasta do mês (_privado/criativos/AAAA-MM), que tem audio/, saida/ e os brutos.
Ver modelos/v8_2026-11.py.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

AQUI = Path(__file__).parent
sys.path[:0] = [str(AQUI), str(AQUI / "legenda")]

from edicao import AUDIO, LOGO, SAIDA, montar  # noqa: E402
import legenda  # noqa: E402
from transcrever import transcrever  # noqa: E402
import sons  # noqa: E402

NATURAL = dict(grade="natural", acab="unsharp=5:5:0.4", zoom=(1.0, 1.0))   # sem zoom, sem filtro pesado


def duracao(arq):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(arq)],
                                capture_output=True, text=True).stdout)


def trilha(musica, destino, voz, total):
    """Música baixa (10%) sob a voz e sobe (45%) quando a voz acaba, junto com o logo."""
    env = f"if(lt(t,{voz - 0.3}),0.10,0.45)"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(AUDIO / musica), "-t", str(total + 0.5),
                    "-af", f"volume='{env}':eval=frame,afade=t=in:d=0.5", "-ar", "48000", str(destino)], check=True)


def cortes(lista):
    """(arquivo, início no bruto, segundo do vídeo em que corta para o próximo) → planos com a duração certa.
    Corte sempre no fim de uma frase da voz: pegue os tempos com legenda.resumo()."""
    planos, t = [], 0.0
    for arq, ini, ate in lista:
        planos.append(dict(arq=arq, ini=ini, dur=round(ate - t, 3), entra="corte", **NATURAL))
        t = ate
    return planos


def criativo(nome, roteiro, lista, voz_mp3, musica="musica-morning-garden.mp3", estilo="editorial", so_resumo=False,
             com_sons=True):
    voz = duracao(AUDIO / voz_mp3)
    total = lista[-1][2]
    pal, dtw = transcrever(AUDIO / voz_mp3)
    tl = legenda.timeline(roteiro, pal, dtw, estilo, voz, total, AUDIO / voz_mp3)
    legenda.resumo(tl)
    if so_resumo:
        return
    base = SAIDA / f"{nome}-base.mp4"
    if not base.exists():   # imagem, voz e música não mudam quando só a legenda muda; apague para refazer
        trilha(musica, AUDIO / f"trilha-{nome}.wav", voz, total)
        marca = (f'<div class="marca"><img src="file://{LOGO}"></div>', voz - 0.2, 99, "fixo")
        montar(f"{nome}-base", cortes(lista), [marca], [(f"trilha-{nome}.wav", 0, total)], [],
               ambiente=[(voz_mp3, 0, voz, 1.0, "")])
    out = SAIDA / f"{nome}.mp4"
    with tempfile.TemporaryDirectory() as d:
        seq = legenda.quadros(tl, total, d)
        efeitos = sons.faixa(tl["graficos"], total, Path(d) / "efeitos.wav") if com_sons else None
        audio = (["-i", str(efeitos)], ";[0:a][2:a]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]", "[a]") \
            if efeitos else ([], "", "0:a")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(base), "-framerate", "30", "-i", str(seq), *audio[0],
                        "-filter_complex", "[0:v][1:v]overlay=0:0:eof_action=pass,format=yuv420p[v]" + audio[1],
                        "-map", "[v]", "-map", audio[2], "-c:v", "libx264", "-preset", "medium", "-crf", "18",
                        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)], check=True)
    previa = SAIDA / "previa" / out.name
    previa.parent.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(out), "-vf", "scale=720:1280", "-c:v", "libx264", "-crf", "24",
                    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(previa)], check=True)
    print("ok", out, f"{total:.1f} s", "| prévia:", previa)
    return out
