"""Efeitos sonoros dos desenhos, sintetizados no ffmpeg (nada baixado, nada pago).
Todos discretos: ficam ~20 dB abaixo da voz. Para mudar um som, mexa aqui e apague assets/sfx/.

QUANDO diz, para cada desenho, que som toca e quantos segundos depois de ele entrar,
casado com a animação de pagina.html (ex.: o pino do mapa assenta em 1,55 s).
"""
import subprocess
from pathlib import Path

PASTA = Path(__file__).parent / "assets/sfx"

SONS = {   # nome: (fonte lavfi, filtros, duração)
    # lápis no papel: ruído agudo, com textura
    "risco": ("anoisesrc=color=pink:amplitude=0.6:seed=7", "highpass=f=2200,lowpass=f=6500,tremolo=f=22:d=0.6,"
              "afade=t=in:d=0.08,afade=t=out:st=0.5:d=0.3,volume=0.55", 0.8),
    # bolha suave: seno que cai de tom
    "pop": ("aevalsrc='0.9*sin(2*PI*(380+520*exp(-t*38))*t)*exp(-t*26)':s=48000", "afade=t=in:d=0.004", 0.25),
    # pop mais grave, para o pino caindo no mapa
    "pino": ("aevalsrc='0.9*sin(2*PI*(170+380*exp(-t*30))*t)*exp(-t*18)':s=48000", "afade=t=in:d=0.004", 0.35),
    # brilho do sol: sininho macio
    "brilho": ("aevalsrc='0.35*(sin(2*PI*1046*t)+0.6*sin(2*PI*1568*t)+0.35*sin(2*PI*2093*t))*exp(-t*3.2)*(1-exp(-t*60))':s=48000",
               "aecho=0.6:0.5:90:0.25", 1.6),
    # sopro curto para o cartão do mapa entrar (bem baixo, não é whoosh de trailer)
    "sopro": ("anoisesrc=color=brown:amplitude=0.8:seed=3", "lowpass=f=900,highpass=f=120,"
              "afade=t=in:d=0.18,afade=t=out:st=0.2:d=0.3,volume=0.6", 0.5),
    # mensagem chegando: dois toquinhos subindo
    "zap": ("aevalsrc='0.6*sin(2*PI*660*t)*exp(-t*30)*lt(t,0.12)+0.6*sin(2*PI*990*(t-0.11))*exp(-(t-0.11)*24)*gte(t,0.11)':s=48000",
            "afade=t=in:d=0.004", 0.4),
    # folha abrindo: pop bem pequeno e agudo
    "folha": ("aevalsrc='0.5*sin(2*PI*(900+700*exp(-t*50))*t)*exp(-t*40)':s=48000", "afade=t=in:d=0.003", 0.15),
}

# pico de cada som depois de normalizar (ruído soa mais alto que tom, então fica mais baixo)
ALVO = {"risco": -15, "sopro": -12, "brilho": -8, "folha": -9}   # o resto: -6 dB

# desenho: [(som, segundos depois de entrar, volume)]
QUANDO = {
    "sol": [("brilho", 0.25, 0.9)],
    "cobre": [("brilho", 0.1, 0.5), ("risco", 0.35, 0.8), ("risco", 1.0, 0.6)],
    "madeira": [("risco", 0.0, 0.8), ("risco", 0.75, 0.6)],
    "planta": [("risco", 0.45, 0.6)] + [("folha", 0.5 + i * 1.3 / 7, 0.7) for i in range(7)],
    "projeto": [("risco", 0.0, 0.9), ("risco", 1.2, 0.6)],
    "medida": [("risco", 0.0, 0.8)],
    "familia": [("risco", 0.05, 0.6)] + [("pop", 0.62 + i * 0.35, 0.75) for i in range(4)],
    "mapa": [("sopro", 0.0, 0.8), ("pino", 1.5, 1.0)],
    "coberta": [("risco", 0.0, 0.8)],
    "telhado": [("risco", 0.3, 0.7)],
    "whats": [("risco", 0.0, 0.5), ("zap", 1.0, 1.0)],
}


def gerar():
    PASTA.mkdir(parents=True, exist_ok=True)
    for nome, (fonte, filtros, dur) in SONS.items():
        destino = PASTA / f"{nome}.wav"
        if destino.exists():
            continue
        bruto = PASTA / f"_{nome}.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"{fonte}", "-t", str(dur),
                        "-af", f"{filtros},aformat=channel_layouts=stereo,aresample=48000", str(bruto)], check=True)
        r = subprocess.run(["ffmpeg", "-i", str(bruto), "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True)
        pico = float(r.stderr.split("max_volume: ")[1].split(" dB")[0])
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(bruto), "-af", f"volume={ALVO.get(nome, -6) - pico}dB",
                        str(destino)], check=True)
        bruto.unlink()


def faixa(graficos, total, destino, ganho_db=-17):
    """Uma faixa com todos os efeitos no tempo de cada desenho, já no volume de fundo."""
    gerar()
    eventos = [(som, g["t0"] + dt, vol) for g in graficos for som, dt, vol in QUANDO.get(g["tipo"], [])]
    eventos = [e for e in eventos if 0 <= e[1] < total - 0.1]
    if not eventos:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", str(total),
                        str(destino)], check=True)
        return destino
    ent, fc = [], []
    for k, (som, t, vol) in enumerate(eventos):
        ent += ["-i", str(PASTA / f"{som}.wav")]
        ms = int(t * 1000)
        fc.append(f"[{k}:a]volume={vol},adelay={ms}|{ms}[e{k}]")
    fc.append(f"{''.join(f'[e{k}]' for k in range(len(eventos)))}amix=inputs={len(eventos)}:normalize=0,"
              f"volume={ganho_db}dB,apad,atrim=duration={total}[s]")
    subprocess.run(["ffmpeg", "-v", "error", "-y", *ent, "-filter_complex", ";".join(fc), "-map", "[s]", "-ar", "48000",
                    str(destino)], check=True)
    return destino


if __name__ == "__main__":
    gerar()
    print("ok", sorted(p.name for p in PASTA.glob("*.wav")))
