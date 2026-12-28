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
const JANELA = 10 * 60e3, MAXIMO = 10, vistos = new Map();
setInterval(() => { for (const [ip, v] of vistos) if (Date.now() - v.desde > JANELA) vistos.delete(ip); }, JANELA).unref();
function demais(ip) {
  const v = vistos.get(ip);
  if (!v || Date.now() - v.desde > JANELA) { vistos.set(ip, { desde: Date.now(), n: 1 }); return false; }
  return ++v.n > MAXIMO;
}

app.get('/saude', (_req, res) => res.json({ ok: true }));
app.post('/api/lead', express.json({ limit: '16kb' }), async (req, res) => {
  const { empresa, ...pedido } = req.body ?? {};
  if (empresa) return res.json({ ok: true });   // campo escondido preenchido: robô
  if (demais(req.ip)) return res.status(429).json({ ok: false });
  try {
    const r = await fetch(new URL('/api/integracoes/leads/formulario', GD_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LP_API_TOKEN}` },
      body: JSON.stringify(pedido),
      signal: AbortSignal.timeout(10_000),
    });
    if (r.ok) return res.json({ ok: true });
    console.error('GD recusou o pedido:', r.status, r.status === 400 ? (await r.json()).detalhes?.map(d => d.path?.join('.')) : '');
    return res.status(r.status === 400 ? 400 : 502).json({ ok: false });
  } catch (e) {
    console.error('Falha ao falar com o GD:', e.message);
    return res.status(502).json({ ok: false });
  }
});
app.use(express.static(PASTA, { extensions: ['html'], setHeaders: (res, arq) => res.set('Cache-Control', /\.(webp|jpg|png|mp4)$/.test(arq) ? 'public, max-age=604800' : 'no-cache') }));
app.use((err, _req, res, _next) => res.status(err.status || 500).json({ ok: false }));
app.listen(PORT, () => console.log(`página na porta ${PORT}`));
