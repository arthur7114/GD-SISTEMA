# Motion 3D e depoimento (aprovado em dezembro de 2026)

Segundo formato aprovado da GD, para anúncio que leva à página de simulação. Três vídeos: Duas casas, Casa de praia (depoimento), Três da tarde.
Antes de escrever, leia [aprendizados.md](aprendizados.md): roteiro, ritmo e o que ele já reprovou.

## Diferenças para o Reels

| | Reels (v8) | 3D e depoimento |
|---|---|---|
| Destino | WhatsApp | Página de simulação |
| Voz | Thiago, v3, com tags de emoção | Isabela (Commercial & Corporate), Eleven v4, em português, sem tags |
| Marca no texto da voz | `Gránd Dezáin` | `Gran Dizáin` (é a grafia dos trechos aprovados) |
| Duração | 19 a 22 s | 35 a 46 s |
| Trilha | Morning Garden | Sintetizada por código, sem amostra de terceiros |
| Fecho | "Chama a gente no WhatsApp" | "Quer solicitar seu orçamento? Clique no botão e faça sua simulação." |
| Preço | Nunca | Só no Duas casas, com número do sistema GD |

O fecho manda para a simulação: não usar esses vídeos em anúncio que abre o WhatsApp.
Na legenda, a marca é sempre "Grand Design".

## Onde está

Tudo fica fora do git, por tamanho. Base: `~/Documents/Dev/Tráfego/GD/Criativos/2026-12/`.

| Caminho | O que é |
|---|---|
| `teste-4/` | projeto dos três aprovados: motor, áudio, mídia e `saida/` com os 6 MP4 |
| `teste-4/ROTEIROS.md` | texto final dos três |
| `teste-4/audio/VOZ.md` | texto colado no gerador de voz e onde ela foi gerada |
| `referencias/` | os dois vídeos que serviram de modelo |
| `teste-4/midia/`, `depoimentos/` | fotos de obra usadas e depoimentos originais |
| `motion-3d/`, `teste-3/` | rodadas **reprovadas**, apesar do nome da primeira. **Não apagar `teste-3`:** `teste-4/midia/casal` é um link para lá |

Cópia no Drive pessoal do Arthur: `Trabalho / Grand Design / Criativos 2026-12`. O projeto editável está na pasta 6, em `.tar`.

## Motor

| Arquivo | O que faz |
|---|---|
| `mundo.js` | 3D em WebGL2: sombra, câmera, fotos como textura |
| `pecas.js` | casa, coberta (pilar, viga, ripa, telha), carro, pessoa, mesa, rede, rua |
| `cenas.js` | direção de cada vídeo em `CENAS.<nome>`: câmera por chaves, etiquetas, legenda, fecho |
| `linha.js` | tempo de cada palavra; gerado por `audio/voz.py`, não editar à mão |
| `render.mjs`, `cena.html` | renderiza quadro a quadro no Chrome sem janela, 30 fps |
| `audio/voz.py` | corta a voz em frases e põe na grade da música |
| `audio/trilha.py`, `audio/mixar.sh` | música e efeitos; mixagem com a voz por cima |
| `folha.sh`, `final.sh` | folha de quadros para revisar; render final em 4 partes |

Precisa de Chrome, node, ffmpeg, ImageMagick (`montage`), `whisper-cli` com `~/.cache/whisper/ggml-large-v3-turbo.bin` e **`/usr/bin/python3`**: o `python3` do terminal não tem numpy.

## Refazer um vídeo

Dentro de `teste-4/`, com `<v>` = `casas`, `casal` ou `tarde` e `<tmp>` = uma pasta vazia:

```bash
(cd audio && /usr/bin/python3 voz.py <v>)       # só se a voz ou o texto mudou; ~1 min
(cd audio && /usr/bin/python3 trilha.py <v>)    # música e efeitos seguem o linha.js
sh audio/mixar.sh <v> <música> <efeitos> <ganho>
zsh folha.sh <v> <tmp>                          # revisar antes do final
zsh final.sh <v> <tmp-vazia> <nome>-9x16.mp4    # ~1 min, sai em saida/
ffmpeg -i saida/<nome>-9x16.mp4 -vf "crop=1080:1350:0:<topo>" -c:v libx264 -crf 18 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a copy -movflags +faststart saida/<nome>-4x5.mp4
```

| `<v>` | `mixar.sh` | `<topo>` do 4:5 | `<nome>` |
|---|---|---|---|
| casas | `-14 -9 1.8` | 200 | 1-duas-casas |
| casal | `-18 -12 1.2` | 130 | 2-casa-de-praia |
| tarde | `-6.5 -4.2 1.2` | 200 | 3-tres-da-tarde |

Mudou só imagem ou etiqueta: basta `folha.sh`, `final.sh` e o recorte.

## Fazer um vídeo novo

1. Copie `teste-4/` para a pasta do mês com `cp -R` e trabalhe na cópia. Não edite o aprovado.
2. Escreva o roteiro e confira todo número no sistema GD.
3. Gere a voz com o texto aprovado por ele e salve em `audio/voz-<v>.mp3`. O site e a conta estão em `teste-4/audio/VOZ.md`.
4. `voz.py`: crie a entrada em `V` com os cortes de cada frase. `silencedetect` mostra onde cortar. O caminho `TP`, do depoimento, aponta para `../../depoimentos`: ajuste se mudar de mês.
5. `cenas.js`: crie `CENAS.<v>`. As cenas usam `T('a')` (início da frase) e `P('a', 'palavra')` para casar imagem e fala.
6. `trilha.py`: tem um trecho por vídeo (`V == 'tarde'`, `cx` para casas, resto para casal). Crie o do novo. O fecho exige as frases `n` ("Quer solicitar…") e `o` ("Clique no botão…").
   No `mixar.sh`, comece com `-14 -9 1.8`, ouça se a voz fica na frente e use o 4º número para chegar a -15 LUFS.
7. `final.sh` e `folha.sh`: ponha em `N` o total de quadros que o `voz.py` imprime.
8. 4:5: escolha o `<topo>` olhando os quadros. Título, etiquetas, legenda e botão precisam caber nos 1350 de altura.

## Checar antes de mandar

- Volume perto de -15 LUFS e pico até -1,5 dBFS (`ebur128=peak=true`).
- Nenhum quadro preto ou congelado (`blackdetect`, `freezedetect`).
- Texto entre as alturas 262 e 1250 no 9:16, longe dos botões do Instagram.
- Transcrever o áudio final e comparar com o roteiro.
- Sem número de casa, placa, saco de lixo ou gente em risco no quadro.

## Cuidados

- `voz.py casal` desfaz o ajuste manual `["dia*", 15.08]` em `linha.js`. Refaça depois de rodar.
- Pasta de quadros suja mistura versões. `final.sh` confere a contagem e para se faltar quadro.
- Foto parada ou repetida foi o que ele mandou polir: variar as obras e mover a câmera.
- Antes de mídia paga, conferir se o plano usado para gerar a voz libera uso comercial. Pendente em 28/12/2026.
