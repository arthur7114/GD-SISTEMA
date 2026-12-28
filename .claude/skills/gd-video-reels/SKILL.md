---
name: gd-video-reels
description: Faz anúncio em vídeo (9:16 e 4:5) da Grand Design nos dois formatos aprovados pelo Arthur — Reels com bruto real de obra, que leva ao WhatsApp, e motion 3D ou depoimento, que leva à página de simulação. Guarda também o que ele já reprovou. Use quando ele pedir criativo, vídeo, Reels, anúncio em vídeo, motion 3D ou 2.5D, depoimento, legenda estilizada, roteiro para voz ou "faz um vídeo novo" para a GD. Só GD; nada de Dataqore/Escale aqui.
---

# Vídeos da Grand Design

Dois formatos aprovados. Escolha pelo destino do anúncio:

| O anúncio leva para | Formato | Leia |
|---|---|---|
| WhatsApp | Reels com bruto real e desenhos, 19 a 22 s | este arquivo |
| Página de simulação | Motion 3D ou depoimento, 35 a 46 s | [motion-3d.md](motion-3d.md) |

Nos dois casos, leia antes [aprendizados.md](aprendizados.md): o que ele reprovou, o roteiro que funcionou e a conferência de números.

# Formato 1: Reels

Formato aprovado em 26/11/2026 depois de seis rodadas reprovadas (v1–v6).
Referência que o Arthur escolheu: https://www.instagram.com/reels/DVt4qzexMiZ/ (madeireiraneves).
Os dois aprovados estão em `modelos/v8_2026-11.py` (v8 A e B): comece por ele.

## O formato

| Peça | Como é |
|---|---|
| Duração | 19–22 s: voz de ~19 s + 1–2 s de logo no fim |
| Imagem | Bruto real de celular: obra, coberta pronta, vigas no céu. Um corte a cada 2–3 s, sempre no fim de uma frase da voz. Sem zoom, sem filtro pesado (`grade="natural"`) |
| Voz | ElevenLabs v3, voz **Thiago (Deep & Relaxing)**. O Arthur gera no portal e manda o mp3. Ver `roteiro-e-voz.md` |
| Legenda | Estilo **editorial**: texto limpo em SF Pro 700 creme, palavra-chave em Baskerville itálico grande, cada palavra entra (fade + subida + desfoque) na hora em que é falada (calibrado no início real da voz, ±0,03 s). Frases compostas por mim em páginas de 1–5 palavras |
| Desenhos | Traço creme que se desenha sozinho, entrando na palavra, um emendando no outro do começo ao fim: sol, coberta fazendo sombra, família debaixo da coberta (avó, pai, mãe, criança acenando), anéis de madeira, trepadeira, planta baixa com cotas, mapa de Fortaleza com pino, pilares + telhado, balão do WhatsApp. **Cada um ≥ 2,5 s na tela**, com movimento leve enquanto fica |
| Som | Voz em primeiro plano; música "Morning Garden" (Pixabay) a 10% sob a voz, sobe para 45% no logo; efeitos discretos sintetizados (lápis, pop, sininho, pino, mensagem) casados com cada desenho (`motor/sons.py`). ~-15 LUFS |
| Fim | Pílula escura com o logo GD entra 0,2 s antes da voz acabar |

## Fluxo

1. **Roteiro**: escreva a copy (dor concreta → coberta em massaranduba → madeira de lei → "a Grand Design… aqui na região de Fortaleza" → "Chama a gente no WhatsApp e pede seu orçamento"). Entregue já com as tags de emoção do ElevenLabs e a pronúncia da marca (`roteiro-e-voz.md`). Ele gera a voz.
2. **Mídia**: brutos novos (nunca os dos anúncios vencedores). Ver `midia-e-meta.md` para baixar do Drive. Assista/folha de quadros antes de escolher; descarte gente sem EPI, número de casa visível, bagunça, vídeo de WhatsApp ruim.
3. **Pasta do mês**: `_privado/criativos/AAAA-MM/` com `audio/`, `saida/`, brutos. Copie `modelos/v8_2026-11.py` para lá e troque roteiro, voz e planos.
4. **Roteiro em páginas** com `*palavra-chave*` e `palavra@desenho` (sintaxe no topo de `motor/legenda/legenda.py`). Rode com `--resumo`: transcreve a voz (whisper local) e imprime cada página e desenho com o tempo. Ajuste os cortes dos planos nesses tempos e confira que cada desenho tem ≥ 2,5 s.
5. **Renderizar** (≈ 5 min por vídeo, rode em background). Sai `saida/<nome>.mp4` (1080p) e `saida/previa/<nome>.mp4` (720p, ~7 MB).
6. **Checar** antes de mandar: folha de quadros com `tile`, quadros únicos (`mpdecimate`), volume (`ebur128`). Ver `gotchas.md`.
7. **Mandar a prévia** com SendUserFile. Nunca vira Artifact.
8. **Meta** só com ok explícito: subir, criar anúncio e ativar são três oks diferentes. Ver `midia-e-meta.md`.

## Regras do Arthur

Valem para os dois formatos, menos onde diz "só no Reels".

- Nada cafona: sem flash, tremida, whoosh de trailer, emoji, transição chamativa. Efeito sonoro só discreto e ligado a um desenho (ele pediu em 26/11/2026).
- Capricho e criatividade: desenhar o que a frase evoca ("lugar preferido da família" → a família debaixo da coberta), dinâmico e suave.
- Legenda sempre do texto do roteiro, com a pontuação certa (pergunta termina em "?"). Nunca do whisper.
- Não prometer "manda foto do espaço que a gente mostra como fica", nem preço pela foto. Só no Reels: também não falar em simulação nem em preço.
- Ninguém sem EPI ou em situação de risco. Número de casa borrado.
- Mídia nova a cada rodada. Música nova quando ele pedir.
- Não usar Magnific nem serviço pago sem ok. Download de arquivo novo pede ok.
- Revisão de copy por agente genérico ou pelo Codex; o motor de GTM da Dataqore não entra aqui.
- Ele fala por áudio, rápido e sem rodeio: responda com a prévia pronta, não com perguntas.

## Arquivos

| Caminho | O que é |
|---|---|
| `motor/reels_voz.py` | `criativo(nome, roteiro, planos, voz_mp3)`: monta base (planos + voz + música + logo), legenda e prévia |
| `motor/legenda/legenda.py` | roteiro → linha do tempo (alinha o texto do roteiro aos tempos do whisper) |
| `motor/legenda/pagina.html` | estilos da legenda (`editorial`, `forte`) e os desenhos (`DESENHO`) |
| `motor/legenda/render.mjs` | renderiza quadro a quadro no Chrome headless via CDP, PNG transparente |
| `motor/transcrever.py` | whisper.cpp: tempo por palavra + DTW, salvo ao lado do mp3 |
| `motor/edicao.py` | motor de planos, texto em HTML, trilha e mixagem (ffmpeg) |
| `motor/sons.py` | efeitos sintetizados e em que momento de cada desenho tocam |
| `roteiro-e-voz.md` | como escrever a copy e o texto do ElevenLabs |
| `midia-e-meta.md` | de onde vêm os brutos e como subir no Meta |
| `gotchas.md` | o que já quebrou e como contornar |
| `motion-3d.md` | segundo formato: 3D ou depoimento para a página de simulação; motor, comandos e como criar outro |
| `aprendizados.md` | o que foi aprovado e reprovado, e a regra que ficou |
