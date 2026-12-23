"""Tempo de cada palavra da voz (whisper.cpp local). Gera, ao lado do mp3:
  <voz>.palavras.json  palavra por palavra (-ml 1 -sow)
  <voz>.dtw.json       tempos por token com DTW (precisa de -nfa, senão o DTW volta -0,01 em tudo)
Uso: python3 transcrever.py audio/voz-x.mp3
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

MODELO = Path.home() / ".cache/whisper/ggml-small.bin"


def transcrever(mp3):
    mp3 = Path(mp3)
    pal, dtw = mp3.with_suffix(".palavras.json"), mp3.with_suffix(".dtw.json")
    if pal.exists() and dtw.exists():
        return pal, dtw
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "v.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-ar", "16000", "-ac", "1", str(wav)], check=True)
        for extra, destino in ((["-ml", "1", "-sow"], pal), (["-dtw", "small", "-nfa"], dtw)):
            base = Path(d) / destino.stem
            subprocess.run(["whisper-cli", "-m", str(MODELO), "-l", "pt", *extra, "-ojf", "-of", str(base), "-f", str(wav)],
                           check=True, capture_output=True)
            shutil.move(f"{base}.json", destino)
    return pal, dtw


if __name__ == "__main__":
    for a in sys.argv[1:]:
        print(transcrever(a))
