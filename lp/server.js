// Servidor da página: entrega os arquivos e repassa o pedido ao GD.
// Env: GD_URL (ex.: https://app.grandesignce.com.br) e LP_API_TOKEN (o mesmo valor no GD).
const express = require('express');
const path = require('node:path');

const { GD_URL, LP_API_TOKEN, PORT = 3000, PASTA = path.join(__dirname, 'public') } = process.env;
if (!GD_URL || !LP_API_TOKEN) { console.error('Faltam GD_URL e LP_API_TOKEN'); process.exit(1); }

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);   // o Easypanel fica na frente; sem isto todo mundo teria o mesmo IP
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN' });
  next();
});

// Até 10 pedidos por IP a cada 10 minutos. Folga para família e rede de celular, que dividem IP.
// Os passos da visita têm conta própria, para nunca tirar a vez de um pedido.
const JANELA = 10 * 60e3, pedidos = new Map(), passos = new Map();
setInterval(() => { for (const m of [pedidos, passos]) for (const [ip, v] of m) if (Date.now() - v.desde > JANELA) m.delete(ip); }, JANELA).unref();
function demais(vistos, ip, maximo) {
  const v = vistos.get(ip);
  if (!v || Date.now() - v.desde > JANELA) { vistos.set(ip, { desde: Date.now(), n: 1 }); return false; }
  return ++v.n > maximo;
}

const noGD = (rota, corpo) => fetch(new URL(rota, GD_URL), {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LP_API_TOKEN}` },
  body: JSON.stringify(corpo),
  signal: AbortSignal.timeout(10_000),
});
const ROBO = /bot|crawl|spider|preview|facebookexternalhit|meta-external|headless|lighthouse/i;

app.get('/saude', (_req, res) => res.json({ ok: true }));
app.post('/api/lead', express.json({ limit: '16kb' }), async (req, res) => {
  const { empresa, ...pedido } = req.body ?? {};
  if (empresa) return res.json({ ok: true });   // campo escondido preenchido: robô
  if (demais(pedidos, req.ip, 10)) return res.status(429).json({ ok: false });
  try {
    const r = await noGD('/api/integracoes/leads/formulario', pedido);
    if (r.ok) return res.json({ ok: true });
    console.error('GD recusou o pedido:', r.status, r.status === 400 ? (await r.json()).detalhes?.map(d => d.path?.join('.')) : '');
    return res.status(r.status === 400 ? 400 : 502).json({ ok: false });
  } catch (e) {
    console.error('Falha ao falar com o GD:', e.message);
    return res.status(502).json({ ok: false });
  }
});
// Passo da visita (abriu, mexeu na medida, pediu...). Responde na hora: se falhar, a pessoa não percebe.
app.post('/api/passo', express.json({ limit: '4kb' }), (req, res) => {
  res.status(204).end();
  if (ROBO.test(req.get('user-agent') ?? 'bot') || demais(passos, req.ip, 200)) return;
  noGD('/api/integracoes/pagina', req.body ?? {})
    .then(r => { if (!r.ok) console.error('GD recusou o passo:', r.status); })
    .catch(e => console.error('Passo não gravado:', e.message));
});
app.use(express.static(PASTA, { extensions: ['html'], setHeaders: (res, arq) => res.set('Cache-Control', /\.(webp|jpg|png|mp4)$/.test(arq) ? 'public, max-age=604800' : 'no-cache') }));
app.use((err, _req, res, _next) => res.status(err.status || 500).json({ ok: false }));
app.listen(PORT, () => console.log(`página na porta ${PORT}`));
