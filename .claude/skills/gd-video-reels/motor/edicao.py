"""Motor de edição dos criativos verticais (1080x1920, 30 fps).

Cada criativo é uma lista de planos, camadas de texto (HTML renderizado pelo Chrome),
flashes, trilha em trechos e efeitos sonoros. Quem usa: reels_voz.py.
"""
import os
import subprocess
import tempfile
from pathlib import Path

# a pasta do mês (_privado/criativos/AAAA-MM) é a pasta de onde o script do criativo roda
BASE = Path(os.environ.get("GD_CRIATIVOS_PASTA", Path.cwd()))
DRIVE, STOCK, AUDIO, SAIDA = BASE / "drive", BASE / "stock", BASE / "audio", BASE / "saida"
LOGO = Path(__file__).parent / "assets/logo-gd-branco.svg"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
W, H, FPS = 1080, 1920, 30
ESPRESSO, BRONZE, CREME, ACENTO = "#382E2A", "#B88B61", "#F3EEE7", "#D9A877"

GRADE = {
    "padrao": "eq=contrast=1.10:saturation=1.15:brightness=0.01,colorbalance=rs=0.03:bs=-0.04:rh=0.02:bh=-0.02",
    "calor": "eq=contrast=1.05:saturation=1.35:brightness=0.10:gamma=1.12,"
             "colorbalance=rs=0.14:gs=0.04:bs=-0.16:rm=0.08:bm=-0.08:rh=0.06:bh=-0.06",
    "frio": "eq=contrast=1.12:saturation=0.45:brightness=-0.07,colorbalance=rs=-0.08:gs=-0.01:bs=0.12:rm=-0.05:bm=0.08",
    "sombra": "eq=contrast=1.08:saturation=1.10:brightness=-0.01,colorbalance=rs=0.02:bs=0.02:rh=0.03:bh=-0.03",
    "noite": "eq=contrast=1.02:saturation=0.6:brightness=0.10:gamma=1.45,colorbalance=rs=-0.06:bs=0.10:rm=-0.03:bm=0.06",
    "natural": "eq=contrast=1.04:saturation=1.08:brightness=0.02",
    "aconchego": "eq=contrast=1.08:saturation=1.20:brightness=0.02,colorbalance=rs=0.07:gs=0.02:bs=-0.07:rm=0.04:bm=-0.04",
}
ACABAMENTO = "unsharp=5:5:0.6,vignette=PI/5,noise=alls=4:allf=t"


def rodar(cmd):
    r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if r.returncode:
        raise SystemExit(" ".join(map(str, cmd))[:600] + "\n" + r.stderr[-2500:])


CSS = f"""
html,body {{ margin:0; width:{W}px; height:{H}px; background:transparent; overflow:hidden; }}
body {{ font-family:'Avenir Next Condensed','Avenir Next',sans-serif; color:{CREME}; position:relative; }}
.sh {{ text-shadow: 0 6px 30px rgba(0,0,0,.55), 0 2px 6px rgba(0,0,0,.5); }}
.acc {{ color:{ACENTO}; }}\n.oculto {{ visibility:hidden; }}\n.ln {{ display:inline; }}
.mono {{ font-family:'IBM Plex Mono','SF Mono',Menlo,monospace; }}
.scrim-t {{ position:absolute; left:0; right:0; top:0; height:1100px;
  background:linear-gradient(rgba(14,10,8,.6), rgba(14,10,8,.3) 45%, rgba(14,10,8,0)); }}
.scrim-b {{ position:absolute; left:0; right:0; bottom:0; height:1150px;
  background:linear-gradient(rgba(14,10,8,0), rgba(14,10,8,.38) 45%, rgba(14,10,8,.7)); }}
.gigante {{ position:absolute; left:0; right:0; top:300px; text-align:center; font-weight:800; font-size:230px;
  line-height:.86; letter-spacing:-3px; text-transform:uppercase; }}
.titulo {{ position:absolute; left:72px; right:72px; top:300px; font-weight:800; font-size:150px; line-height:.9;
  text-transform:uppercase; letter-spacing:-1px; }}
.titulo small {{ display:block; font-size:70px; font-weight:600; letter-spacing:2px; margin-bottom:18px; color:{ACENTO}; }}
.base {{ position:absolute; left:72px; right:72px; bottom:330px; font-weight:800; font-size:132px; line-height:.92;
  text-transform:uppercase; letter-spacing:-1px; }}
.base small {{ display:block; font-size:62px; font-weight:600; letter-spacing:1px; text-transform:none; margin-top:24px; color:{CREME}; }}
.centro {{ position:absolute; left:60px; right:60px; top:0; bottom:0; display:flex; flex-direction:column;
  justify-content:center; align-items:center; text-align:center; font-weight:800; font-size:150px; line-height:.9;
  text-transform:uppercase; }}
.hud {{ position:absolute; right:64px; top:150px; display:flex; align-items:center; gap:18px; font-size:64px; font-weight:600;
  background:rgba(14,10,8,.55); padding:14px 30px; border-radius:16px; }}
.hud i {{ width:22px; height:22px; border-radius:50%; background:{ACENTO}; display:block; }}
.selo {{ position:absolute; left:72px; top:170px; font-size:40px; letter-spacing:6px; text-transform:uppercase; color:{ACENTO};
  font-weight:600; border-left:6px solid {ACENTO}; padding-left:20px; }}
.end {{ position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; }}
.end img {{ width:500px; margin-top:380px; }}
.end .h {{ margin-top:80px; font-weight:800; font-size:108px; text-transform:uppercase; text-align:center; line-height:.94; }}
.end .s {{ margin-top:34px; font-weight:600; font-size:52px; text-align:center; line-height:1.2; max-width:860px; }}
.end .s b {{ color:{ACENTO}; }}
.btn {{ position:absolute; left:50%; transform:translateX(-50%); top:1330px; background:{ACENTO};
  color:{ESPRESSO}; font-weight:800; font-size:58px; letter-spacing:1px; padding:30px 64px;
  border-radius:999px; text-transform:uppercase; white-space:nowrap;
  box-shadow:0 12px 40px rgba(0,0,0,.35); display:flex; align-items:center; gap:22px; }}
.btn svg {{ width:60px; height:60px; }}
.veu {{ position:absolute; left:0; right:0; top:260px; height:900px;
  background:linear-gradient(rgba(14,10,8,0), rgba(14,10,8,.30) 30%, rgba(14,10,8,.30) 62%, rgba(14,10,8,0)); }}
.nota {{ position:absolute; left:84px; right:84px; top:560px; font-family:'Avenir Next',sans-serif;
  font-weight:600; font-size:86px; line-height:1.1; letter-spacing:-.5px; }}
.nota small {{ display:block; font-size:34px; font-weight:600; letter-spacing:7px; text-transform:uppercase;
  color:{ACENTO}; margin-bottom:26px; }}
.fim {{ position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; font-family:'Avenir Next',sans-serif; }}
.fim img {{ width:380px; margin-top:420px; }}
.fim .h {{ margin-top:90px; font-weight:600; font-size:84px; text-align:center; line-height:1.1; max-width:900px; }}
.fim .s {{ margin-top:36px; font-weight:500; font-size:48px; text-align:center; line-height:1.3; max-width:860px; opacity:.92; }}
.fim .s b {{ color:{ACENTO}; font-weight:600; }}
.cx {{ position:absolute; left:72px; right:72px; top:540px; font-family:'Avenir Next',sans-serif; }}
.cx .r {{ display:inline-block; background:{ACENTO}; color:{ESPRESSO}; font-weight:700; font-size:32px; letter-spacing:5px;
  text-transform:uppercase; padding:12px 22px; border-radius:12px; margin-bottom:18px; }}
.cx .t {{ display:inline; background:rgba(28,21,17,.84); color:{CREME}; font-weight:600; font-size:80px; line-height:1.42;
  letter-spacing:-.5px; padding:6px 26px; border-radius:18px; -webkit-box-decoration-break:clone; box-decoration-break:clone; }}
.cx .t b {{ color:{ACENTO}; font-weight:700; }}
.lg {{ position:absolute; left:60px; right:60px; top:1190px; text-align:center; font-family:'Avenir Next',sans-serif; }}
.lg .t {{ display:inline; background:rgba(28,21,17,.84); color:{CREME}; font-weight:600; font-size:64px; line-height:1.45;
  letter-spacing:-.3px; padding:6px 24px; border-radius:16px; -webkit-box-decoration-break:clone; box-decoration-break:clone; }}
.lg .t b {{ color:{ACENTO}; font-weight:700; }}
.quem {{ position:absolute; left:60px; top:150px; font-family:'Avenir Next',sans-serif; background:rgba(28,21,17,.84);
  color:{CREME}; font-size:40px; font-weight:600; padding:12px 24px; border-radius:14px; }}
.quem small {{ color:{ACENTO}; font-weight:600; }}
.pal {{ position:absolute; left:40px; right:40px; top:900px; text-align:center; font-family:'Avenir Next',sans-serif;
  font-weight:700; font-size:104px; line-height:1.05; letter-spacing:-1px; color:#fff;
  text-shadow:0 0 3px rgba(0,0,0,.95), 0 0 10px rgba(0,0,0,.7), 0 4px 26px rgba(0,0,0,.8), 0 2px 2px rgba(0,0,0,.7); }}
.pal b {{ color:{ACENTO}; }}
.marca {{ position:absolute; left:50%; transform:translateX(-50%); top:1470px; background:rgba(28,21,17,.84);
  padding:22px 40px; border-radius:18px; }}
.marca img {{ width:230px; display:block; }}
.rodape {{ position:absolute; left:0; right:0; top:1520px; text-align:center; font-size:40px; letter-spacing:6px;
  text-transform:uppercase; color:{ACENTO}; font-weight:600; }}
"""

WA = ('<svg viewBox="0 0 24 24" fill="#382E2A"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2'
      'a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1'
      '-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 '
      '0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3'
      ' 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>')


def encerramento(titulo, sub):
    return (f'<div class="end"><img src="file://{LOGO}"><div class="h sh">{titulo}</div>'
            f'<div class="s sh">{sub}</div></div>')


BOTAO = f'<div class="btn">{WA}Chama no WhatsApp</div><div class="rodape">Fortaleza e região</div>'


class Tipo:
    def __init__(self, tmp):
        self.tmp, self.n = tmp, 0

    def png(self, corpo):
        self.n += 1
        h, p = self.tmp / f"txt{self.n:02d}.html", self.tmp / f"txt{self.n:02d}.png"
        h.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><body>{corpo}</body>")
        rodar([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
               f"--window-size={W},{H}", "--default-background-color=00000000", f"--screenshot={p}", f"file://{h}"])
        return p


def plano(p, out):
    """p: dict(arq, ini, dur, zoom=(a,b), vel=1, grade='padrao', bloom=0, extra='')."""
    arq, dur = p["arq"], p["dur"]
    z0, z1 = p.get("zoom", (1.0, 1.08))
    pad = p.get("_pad", 0)
    sh = p.get("shake", 0)
    if sh:
        z0, z1 = max(z0, 1.05), max(z1, 1.05)
    vel = p.get("vel", 1.0)
    foto = str(arq).lower().endswith((".jpg", ".jpeg", ".png"))
    # zoom com zoompan sobre a imagem em 2x (scale eval=frame dá segfault no ffmpeg 8.1.2 daqui)
    z = f"({z0}+({z1}-{z0})*in_time/{dur})"
    jx = f"+if(lt(in_time,{sh}),36*sin(in_time*97)*(1-in_time/{sh}),0)" if sh else ""
    jy = f"+if(lt(in_time,{sh}),28*cos(in_time*83)*(1-in_time/{sh}),0)" if sh else ""
    mov = (f"scale={2 * W}:{2 * H}:flags=lanczos,zoompan=z='{z}':x='iw/2-(iw/zoom/2){jx}'"
           f":y='ih/2-(ih/zoom/2){jy}':d=1:s={W}x{H}:fps={FPS}")
    if z0 == z1 == 1.0 and not sh:
        mov = "null"
    enc = f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},setsar=1"
    if foto:
        src = ["-loop", "1", "-framerate", str(FPS), "-t", str(dur + pad), "-i", str(arq)]
        pre = ""
    else:
        src = ["-ss", str(p.get("ini", 0)), "-t", str((dur + pad) / vel + 0.3), "-i", str(arq)]
        pre = f"setpts=PTS/{vel}," if vel != 1 else ""
    g = GRADE[p.get("grade", "padrao")]
    fc = f"[0:v]{pre}fps={FPS},{enc},{g}[g];"
    if p.get("bloom"):
        fc += (f"[g]split[a][b];[b]gblur=sigma=40[bb];[a][bb]blend=all_mode=screen:all_opacity={p['bloom']}[g2];")
    else:
        fc += "[g]null[g2];"
    fc += f"[g2]{p.get('acab', ACABAMENTO)},{mov}{p.get('extra', '')},trim=duration={dur + pad},setpts=PTS-STARTPTS,format=yuv420p[v]"
    rodar(["ffmpeg", "-y", *src, "-filter_complex", fc, "-map", "[v]", "-an", "-r", str(FPS),
           "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-threads", "4", str(out)])


TRANS = {
    "corte": ("fade", 0.034), "chicote": ("smoothleft", 0.22), "chicote_dir": ("smoothright", 0.22),
    "sobe": ("smoothup", 0.22), "zoom": ("fadefast", 0.16), "dissolve": ("dissolve", 0.4),
    "branco": ("fadewhite", 0.3), "fatia": ("hlslice", 0.26), "borrao": ("hblur", 0.26), "preto": ("fadeblack", 0.3),
    "cruza": ("fade", 0.3), "desliza": ("smoothleft", 0.4), "sobe_suave": ("smoothup", 0.4),
    "curto": ("fade", 0.134),
}
WHOOSH = {"chicote", "chicote_dir", "sobe", "zoom", "fatia", "borrao", "desliza", "sobe_suave"}


def montar(nome, planos, textos, musica, sfx, flashes=(), ambiente=()):
    """
    planos: lista de dict (ver plano); o último costuma ser o fundo do encerramento.
    textos: (html, t0, t1, anim) com anim em up|left|pop|fade.
    musica: lista de (arquivo, ini_no_arquivo, dur) colados com crossfade curto.
    sfx: (arquivo, t0, volume).
    flashes: (t, cor, dur).
    ambiente: (arquivo, t0, t1, volume, filtro_extra) em loop.
    """
    SAIDA.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        tipo = Tipo(tmp)
        trans = [TRANS[p.get("entra", "corte")] for p in planos]
        for i, p in enumerate(planos):
            # folga de 2 quadros: sem ela, plano arredondado para baixo termina antes da transição e o xfade congela
            p["_pad"] = trans[i + 1][1] + 2 / FPS if i + 1 < len(planos) else 0
        clips = []
        for i, p in enumerate(planos):
            out = tmp / f"c{i:02d}.mp4"
            plano(p, out)
            clips.append(out)
        total = round(sum(p["dur"] for p in planos), 3)
        base = tmp / "base.mp4"
        xe, xf, cad, T = [], [], "[0:v]", 0.0
        for i, c in enumerate(clips):
            xe += ["-i", str(c)]
        sfx = list(sfx)
        for i in range(1, len(clips)):
            T += planos[i - 1]["dur"]
            tipo_x, td = trans[i]
            xf.append(f"{cad}[{i}:v]xfade=transition={tipo_x}:duration={td}:offset={T:.3f}[x{i}]")
            cad = f"[x{i}]"
            nome_t = planos[i].get("entra", "corte")
            if nome_t in WHOOSH and planos[i].get("som", True):
                sfx.append((f"whoosh{1 + i % 2}.mp3", max(0, T - 0.15), 0.22))
        xf.append(f"{cad}format=yuv420p[vb]")
        rodar(["ffmpeg", "-y", *xe, "-filter_complex", ";".join(xf), "-map", "[vb]", "-r", str(FPS),
               "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-threads", "4", str(base)])

        ent, fc, ult = ["-i", str(base)], [], "0:v"
        k = 0
        exp = []
        for html_, t0, t1, anim in textos:
            n = html_.count('<span class="ln')
            if anim != "build" or n < 2:
                exp.append((html_, t0, t1, "up" if anim == "build" else anim, True, True))
                continue
            st = 0.2
            for j in range(n):
                partes = html_.split('<span class="ln')
                h = partes[0] + "".join(('<span class="ln' if q <= j else '<span class="ln oculto') + x
                                        for q, x in enumerate(partes[1:]))
                a0 = t0 + j * st
                a1 = t0 + (j + 1) * st if j < n - 1 else t1
                exp.append((h, a0, a1, "up" if j == 0 else "nada", j == 0, j == n - 1))
                if j:
                    sfx.append(("pop.mp3", a0, 0.18))
        for html_, t0, t1, anim, f_in, f_out in exp:
            k += 1
            png = tipo.png(html_)
            ent += ["-loop", "1", "-framerate", str(FPS), "-t", str(total), "-i", str(png)]
            a = 0.22 if anim != "fade" else 0.3
            fi, fo = (0.35, 0.3) if anim in ("suave", "fixo") else (min(a, 0.16), 0.1)
            f = f"[{k}:v]format=rgba"
            if f_in and not (anim == "fixo" and t0 == 0):
                f += f",fade=t=in:st={t0}:d={fi}:alpha=1"
            if t1 < total - 0.01 and f_out:
                f += f",fade=t=out:st={max(t0, t1 - fo)}:d={fo}:alpha=1"
            fc.append(f + f"[t{k}]")
            if anim == "up":
                pos = f"x=0:y='if(lt(t,{t0}+{a}),60*pow(1-(t-{t0})/{a},3),0)'"
            elif anim == "left":
                pos = f"x='if(lt(t,{t0}+{a}),-80*pow(1-(t-{t0})/{a},3),0)':y=0"
            elif anim == "suave":
                pos = f"x=0:y='if(lt(t,{t0}+0.45),26*pow(1-(t-{t0})/0.45,3),0)'"
            elif anim == "pop":
                pos = f"x=0:y='if(lt(t,{t0}+0.3),40*pow(1-(t-{t0})/0.3,3),0)'"
            else:
                pos = "x=0:y=0"
            fc.append(f"[{ult}][t{k}]overlay={pos}:enable='between(t,{t0},{t1})':eval=frame[o{k}]")
            ult = f"o{k}"
        for t, cor, dur in flashes:
            k += 1
            ent += ["-f", "lavfi", "-t", str(total), "-i", f"color={cor}:s={W}x{H}:r={FPS}"]
            fc.append(f"[{k}:v]format=rgba,fade=t=in:st={t - 0.12}:d=0.12:alpha=1,"
                      f"fade=t=out:st={t}:d={dur}:alpha=1[f{k}]")
            fc.append(f"[{ult}][f{k}]overlay=enable='between(t,{t - 0.15},{t + dur + 0.05})'[o{k}]")
            ult = f"o{k}"
        fc.append(f"[{ult}]null[vout]")

        # trilha em trechos
        mix = []
        partes = []
        for j, (arq, ini, dur) in enumerate(musica):
            k += 1
            ent += ["-ss", str(ini), "-t", str(dur + 0.3), "-i", str(AUDIO / arq)]
            partes.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo[m{j}]")
        cad = "[m0]"
        for j in range(1, len(musica)):
            partes.append(f"{cad}[m{j}]acrossfade=d=0.25:c1=tri:c2=tri[mc{j}]")
            cad = f"[mc{j}]"
        partes.append(f"{cad}atrim=duration={total},afade=t=out:st={total - 1.2}:d=1.2,volume=0.8[mus]")
        fc += partes
        mix.append("[mus]")
        for j, (arq, t0, t1, vol, filt) in enumerate(ambiente):
            k += 1
            ent += ["-i", str(AUDIO / arq)]
            fc.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration={t1 - t0},"
                      f"afade=t=in:d=0.05,afade=t=out:st={t1 - t0 - 0.25}:d=0.25{filt},volume={vol},"
                      f"adelay={int(t0 * 1000)}|{int(t0 * 1000)}[amb{j}]")
            mix.append(f"[amb{j}]")
        for j, (arq, t0, vol) in enumerate(sfx):
            k += 1
            ent += ["-i", str(AUDIO / arq)]
            fc.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo,volume={vol},"
                      f"adelay={int(t0 * 1000)}|{int(t0 * 1000)}[s{j}]")
            mix.append(f"[s{j}]")
        fc.append(f"{''.join(mix)}amix=inputs={len(mix)}:normalize=0,alimiter=limit=0.95,"
                  f"loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,"
                  f"atrim=duration={total}[aout]")
        out = SAIDA / f"{nome}.mp4"
        rodar(["ffmpeg", "-y", *ent, "-filter_complex", ";".join(fc), "-map", "[vout]", "-map", "[aout]",
               "-t", str(total), "-r", str(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-threads", "4",
               "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)])
        print("ok", out, total)
        return out
