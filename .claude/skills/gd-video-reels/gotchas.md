# Gotchas

## Ferramentas desta máquina

| Problema | Contorno |
|---|---|
| ffmpeg 8.1.2 sem `drawtext` nem `libass` | Todo texto é HTML renderizado no Chrome headless (PNG transparente) e sobreposto |
| `scale … eval=frame` dá segfault | Zoom com `zoompan` sobre a imagem em 2x (já no `edicao.py`) |
| `xfade` congela quadros quando a duração do plano arredonda para baixo | Folga de 2 quadros no fim de cada plano (`_pad`, já no `edicao.py`) |
| whisper DTW devolve `-0,01` em tudo | Rodar com `-nfa` (sem flash attention) |
| Pixabay 403 no curl | Baixar pelo Chrome |
| Codex: `gpt-6.2-astra` e `gpt-6.2-sol` não liberados no plano | `codex exec --skip-git-repo-check -C <dir> -i quadro.jpg -o saida.md "<pedido>"` com o modelo padrão (gpt-6.1-sol) |

## Legenda

- O whisper erra: "Seu" vira "Se o", "Grand Design" vira "grande exame", "massaranduba" vira "maçaranduba", e a pergunta vira vírgula. Por isso o texto vem do roteiro e o whisper só dá o tempo; o alinhamento é por `difflib`.
- Sincronia medida contra `silencedetect` (26/11/2026): o segmento do whisper adianta 0,15–0,25 s depois de pausa; o DTW chega 0,11 s depois do início real. Regra em `tempos()`: DTW − 0,11, cola no início de fala (começo de frase até 0,3 s, meio até 0,1 s), adianta 0,03 s. Ficou ±0,03 s em todo começo de frase.
- Para conferir: `ffmpeg -i voz.mp3 -af silencedetect=noise=-38dB:d=0.08 -f null -` e comparar os `silence_end` com o `--resumo`.
- Destaque dourado/amarelo some sobre madeira e telha. Creme `#FFF3DC` com sombra dupla e véu escuro radial atrás da frase.
- Palavra longa (MASSARANDUBA, GRAND DESIGN) estoura a tela: `caber()` encolhe a linha.
- Palavras invisíveis ocupam o lugar (layout estável): a frase não pula quando a palavra entra.

## Ritmo (o que ele reprovou)

- v4–v6: cards demais, texto que não dá para ler, cortes rápidos, efeitos → "cafona", "não serve".
- Depoimento de cliente (v6): reprovado no Reels. No formato para a página, com outro roteiro, foi aprovado em 23/12/2026 (Casa de praia).
- v7 com 7 desenhos de ~1 s: "rápido demais, não deu pra sentir, não ficou suave". Regra: desenho fica até o próximo, ≥ 2,5 s, traço de ~1 s, entrada e saída em fade, leve respiração (escala 1,2%/s).

## Render e checagem

- `saida/<nome>-base.mp4` fica em cache: mudou plano, voz ou música → apague a base. Mudou só legenda/desenho → reaproveita.
- ~5 min por vídeo (648 quadros): rode em background.
- Testar desenho solto (30 s): timeline JSON com só `graficos` e `paginas: []`, `node motor/legenda/render.mjs tl.json motor/legenda/pagina.html <pasta> 12`, folha de quadros sobre fundo marrom (`color=c=0x6B5A48`).
- Em SVG, escala de um elemento: `translate(cx cy) scale(k) translate(-cx -cy)`; `transform-origin` em CSS não funciona direito.
- Quadros únicos: `ffmpeg -i v.mp4 -vf mpdecimate -f null -` deve dar o total (ex.: 648/648).
- Volume: `ebur128` entre -14 e -15 LUFS.
- Folha de quadros nos momentos dos desenhos e das palavras longas antes de mandar.
