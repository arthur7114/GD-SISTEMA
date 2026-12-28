# Roteiro e voz do Reels

Vale só para o Reels que leva ao WhatsApp. Vídeo 3D ou depoimento usa outra voz, outra grafia da marca e outro fecho: [motion-3d.md](motion-3d.md).

## Estrutura da copy (~50 palavras, ~19 s de voz)

| Bloco | Exemplo aprovado (A) |
|---|---|
| Dor concreta, em pergunta | "Seu quintal pega sol o dia inteiro?" |
| Solução | "Uma coberta em massaranduba resolve isso." |
| Material | "É madeira de lei: firme, resistente… e bonita por muitos anos." |
| Marca + região | "A Grand Design projeta e instala sob medida, aqui na região de Fortaleza." |
| Fecho de processo | "Do primeiro pilar à última telha." |
| Pedido | "Chama a gente no WhatsApp e pede seu orçamento." |

Sempre: "coberta em massaranduba", "aqui na região de Fortaleza" (pedidos dele, 25/11/2026).
Nunca: prometer mostrar como fica pela foto, preço, simulação.

## Texto para colar no ElevenLabs (modelo v3, voz Thiago — Deep & Relaxing)

```
[curious] Seu quintal pega sol o dia inteiro?
[short pause]
[calm] Uma coberta em massaranduba resolve isso.
[warm] É madeira de lei: firme, resistente… e bonita por muitos anos.
[confident] A Gránd Dezáin projeta e instala sob medida, aqui na região de Fortaleza.
[short pause]
[proud] Do primeiro pilar à última telha.
[friendly] Chama a gente no WhatsApp e pede seu orçamento.
```

- **Pronúncia da marca**: ele quer "grÁnd desÁIgn", não "grend desaini". Só no texto da voz escreva `Gránd Dezáin` (alternativas: `Grand Dezáin`, `Gran-dezáin`). A legenda continua "Grand Design". Melhor ainda: dicionário de pronúncia no ElevenLabs com alias `Grand Design` → `Gránd Dezáin`.
- "WhatsApp" estranho → `uatsap` no texto da voz.
- Tags que funcionaram: `[curious]` na pergunta, `[calm]`/`[warm]` no meio, `[confident]` na marca, `[proud]`, `[friendly]` no pedido, `[short pause]` entre blocos.
- Ele manda o mp3 com nome tipo `…_Thiago - Deep & Relaxing….mp3`; copie para `audio/voz-<nome>.mp3`.

## Legenda em páginas

Eu componho as páginas acompanhando a respiração da fala. Uma ideia por página, palavra-chave marcada:

```
"Seu@sol+1 quintal | pega *sol*", "o dia | *inteiro?*",
"Uma *coberta* | em *massaranduba*", "*resolve* isso.",
```

- Palavra-chave = o que carrega a emoção (sol, inteiro?, coberta, madeira, Fortaleza, WhatsApp, orçamento). Uma ou duas por página.
- A marca é sempre `*Grand* *Design*` na mesma página.
- Desenho entra na palavra que o motiva; pode entrar no começo da frase para ter tempo (o sol entra em "Seu" e nasce durante a pergunta).
- Desenhos que existem: `sol`, `cobre` (sol + coberta se desenhando + sombra), `familia`, `madeira`, `planta` (trepadeira com folhas), `projeto` (planta baixa com cotas e lápis), `medida`, `mapa`, `coberta` (pilares), `telhado` (acompanha a coberta), `whats`. Desenho novo: escreva no `DESENHO` de `pagina.html` (traço creme `#FFF3DC`, se desenhando em ≥ 0,8 s, com um movimento leve depois) e o som dele em `QUANDO` de `sons.py`. Teste solto antes do vídeo inteiro (ver `gotchas.md`).
- Ritmo: o v7 com desenhos de ~1 s foi "rápido demais, não deu pra sentir". O v8 tem um desenho emendado no outro, cada um de 2,5 a 3,8 s, entrando no começo da frase que ele ilustra.
