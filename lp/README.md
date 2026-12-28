# Página de orçamento

Página de anúncio com simulação de preço. Tem servidor próprio (`server.js`), separado do sistema: entrega `public/` e repassa o pedido para `POST /api/integracoes/leads/formulario` do GD.

| Variável | O que é |
|---|---|
| `GD_URL` | endereço do GD |
| `LP_API_TOKEN` | mesmo valor do GD; só envia pedido |
| `PORT` | padrão 3000 |

- Saúde: `GET /saude`. Sem `GD_URL` e `LP_API_TOKEN` o servidor não sobe.
- Rodar: `npm ci && GD_URL=http://localhost:3000 LP_API_TOKEN=... PORT=4182 npm start`
- Pixel do Meta: id em `GD.pixel`, no `public/gd.js`. Vazio, nenhum evento sai. O `Lead` sai na página de obrigado, uma vez por pedido.
- Passos da visita: `registra()` no `public/gd.js` manda para `/api/passo`, que repassa ao GD (`POST /api/integracoes/pagina`). Os nomes se repetem em `src/services/leads/pagina.ts`.
- Tipos, prazos e cidades de foco se repetem em `src/services/leads/formulario.ts`. Mudou aqui, muda lá; senão o GD recusa o pedido.
- Depoimento novo só entra com autorização de quem aparece.
