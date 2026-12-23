# Mídia e Meta

## De onde vêm os brutos

- **Drive da GD**: as pastas raiz estão em `_privado/criativos/ids-midia-e-meta.md` (fora do git; o repositório é público).
  - Listar: `https://drive.google.com/embeddedfolderview?id=<pasta>` (HTML com subpastas e arquivos; percorrer recursivamente).
  - Baixar: `https://drive.usercontent.google.com/download?id=<id>&export=download&confirm=t`.
  - ~90% é obra crua de celular. Não tem drone nem família usando o espaço: o formato com voz existe por isso.
  - Já usados em 2026-11 (não repetir sem ele pedir): `_privado/criativos/2026-11/drive2/voz/lista.tsv` e os planos de `modelos/v8_2026-11.py`.
- **WhatsApp "Fotos Grand Design"** (grupo arquivado, WhatsApp Web no Chrome dele): galeria do mês → baixar em zip.
- Antes de escolher: folha de quadros (`ffmpeg … select=…,scale=270:480,tile=8x2`) e olhar gente, EPI, números de casa, objetos feios (ex.: cadeira de plástico roxa na varanda).

## Música

- Pixabay, sem atribuição. O CDN dá 403 para curl: baixar pela página no Chrome (fetch → blob → download), um por vez; o Chrome bloqueia o segundo download automático.
- Em uso: `audio/musica-morning-garden.mp3`. Download novo pede ok.

## Subir no Meta (só com ok explícito)

1. Arquivo 1080p de `saida/`, não a prévia.
2. `ads_create_upload_url` não está liberado: subir no S3 da GD (`criativos-meta/<AAAA-MM>/`) com URL assinada de 1 h e chamar `ads_creative_upload_media` em modo URL. Funciona para vídeo; para imagem (capa) falha, porque o Meta recodifica o `%2F` da assinatura. Sem capa própria, o Meta usa um quadro do vídeo.
3. Anúncio de mensagem (CTWA) no conjunto **Teste**. Texto sem promessa de foto.
4. A conta está em modo rascunho: tudo precisa de `ads_activate_entity` com `object_ids`. Ativar é outro ok.
5. Conferir com `ads_get_ad_entities` (rascunho vazio + anúncios `ACTIVE`/`IN_PROCESS`) antes de dizer que está no ar.
6. Qual conta: em 26/11/2026 ele pediu para voltar para a CA Grand Design; confirme antes. Ids da conta, da campanha de teste e do conjunto em `_privado/criativos/ids-midia-e-meta.md`. Detalhes na memória `gd-meta-vencedores-teste` e `gd-meta-ads-conta`.
