// Desenha uma coberta de madeira em 3D no canvas, na medida pedida (em metros).
// desenhaCoberta(ctx, W, H, { l, c, cotas, pilares, vigas, ripas, telhas, carro, giro, escala })
// Cada etapa vai de 0 a 1; o mesmo desenho serve para a página e para o vídeo.
const COR = { chao: '#d8c9ae', piso: '#e9dcc4', parede: '#f1e4cb', muro: '#e4d3b4', madeira: '#8a3b25', telha: '#cd6f43', carro: '#fdfaf3', vidro: '#3a3431', porta: '#7a3522', folha: '#5f7d3c', vaso: '#b0552f', tinta: '#2c201b' };
const tom = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = x => Math.max(0, Math.min(255, Math.round(x * k))); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; };
const lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const suave = t => { t = lim(t); return 1 - (1 - t) ** 3; };

function desenhaCoberta(ctx, W, H, o) {
  const { l, c } = o, e = { cotas: 1, pilares: 1, vigas: 1, ripas: 1, telhas: 1, carro: 1, carros: 1, giro: 0, incl: 21, sombra: [.28, .28], base: 0, rede: 0, ...o };
  const a = (33 + e.giro) * Math.PI / 180, p = e.incl * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(p), sp = Math.sin(p);
  const zt = y => 2.5 + y / c * .6;               // queda do telhado: alto na casa, baixo na frente
  const cru = (x, y, z) => { const X = x - l / 2, Y = y - c / 2; return [X * ca + Y * sa, -((-X * sa + Y * ca) * sp + z * cp)]; };
  // enquadra a cena inteira
  const lados = [[-.5, -1.5, 0], [l + 1.3, -1.5, 0], [l + 1.3, c + .3, 0], [l + .9, c + .3, 3.7], [-.5, c + .3, 3.7], [-.5, -1.5, 2.1]].map(q => cru(...q));
  const xs = lados.map(q => q[0]), ys = lados.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = e.escala || Math.min(W * .94 / (x1 - x0), H * .94 / (y1 - y0));
  const P = (x, y, z) => { const q = cru(x, y, z); return [W / 2 + (q[0] - (x0 + x1) / 2) * s, H / 2 + (q[1] - (y0 + y1) / 2) * s]; };
  const cam = [sa * cp, -ca * cp, sp], luz = [-.42, -.55, .72];
  const face = (pts, cor, alfa = 1) => { ctx.globalAlpha = alfa; ctx.fillStyle = cor; ctx.beginPath(); pts.forEach((q, i) => { const r = P(...q); i ? ctx.lineTo(...r) : ctx.moveTo(...r); }); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; };
  const normal = q => { const u = q[1].map((v, i) => v - q[0][i]), w = q[2].map((v, i) => v - q[0][i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], m = Math.hypot(...n) || 1; return n.map(v => v / m); };
  const ponto = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const luzDe = n => .74 + .34 * Math.max(0, ponto(n, luz));
  // sólido com base (4 pontos) e topo (4 pontos), em sentido anti-horário visto de cima
  const solido = (b, t, cor, alfa = 1) => { for (const f of [[b[0], b[1], t[1], t[0]], [b[1], b[2], t[2], t[1]], [b[2], b[3], t[3], t[2]], [b[3], b[0], t[0], t[3]], t]) { const n = normal(f); if (ponto(n, cam) > 0) face(f, tom(cor, luzDe(n)), alfa); } };
  const caixa = (xa, xb, ya, yb, za, zb, cor, alfa) => { const q = z => [[xa, ya, z], [xb, ya, z], [xb, yb, z], [xa, yb, z]]; solido(q(za), q(zb), cor, alfa); };
  // peça que acompanha a queda do telhado
  const caida = (xa, xb, ya, yb, dz, h, cor, alfa) => solido([[xa, ya, zt(ya) + dz], [xb, ya, zt(ya) + dz], [xb, yb, zt(yb) + dz], [xa, yb, zt(yb) + dz]], [[xa, ya, zt(ya) + dz + h], [xb, ya, zt(ya) + dz + h], [xb, yb, zt(yb) + dz + h], [xa, yb, zt(yb) + dz + h]], cor, alfa);

  // chão, piso e sombra (sombra: quanto ela anda em x e em y por metro de altura)
  if (e.base) caixa(-.5, l + 1.3, -1.5, c + .3, -e.base, 0, COR.chao);
  face([[-.5, -1.5, 0], [l + 1.3, -1.5, 0], [l + 1.3, c + .3, 0], [-.5, c + .3, 0]], COR.chao);
  face([[0, 0, 0], [l, 0, 0], [l, c, 0], [0, c, 0]], COR.piso);
  const somb = suave(e.telhas);
  if (somb) {
    ctx.save(); ctx.beginPath(); [[-.35, -1.5, 0], [l + 1.3, -1.5, 0], [l + 1.3, c, 0], [-.35, c, 0]].forEach((q, i) => { const r = P(...q); i ? ctx.lineTo(...r) : ctx.moveTo(...r); }); ctx.clip();
    const [kx, ky] = e.sombra; face([[-.3 + 2.5 * kx, -.4 + 2.5 * ky, 0], [l + .3 + 2.5 * kx, -.4 + 2.5 * ky, 0], [l + .3 + 3.1 * kx, c + 1, 0], [-.3 + 3.1 * kx, c + 1, 0]], 'rgba(70,42,28,.42)', somb); ctx.restore();
  }
  // casa e muro
  caixa(-.5, l + .9, c + .1, c + .3, 0, 3.7, COR.parede);
  const Y = c + .1, quadro = (xa, xb, za, zb, cor) => face([[xa, Y, za], [xb, Y, za], [xb, Y, zb], [xa, Y, zb]], cor);
  const pm = l * .3; quadro(pm - .55, pm + .55, 0, 2.2, tom(COR.porta, .8)); quadro(pm - .45, pm + .45, .05, 2.1, COR.porta);
  if (l > 2.6) { const j = l * .74, m = Math.min(.75, l * .16); quadro(j - m - .07, j + m + .07, .93, 2.07, '#fff'); quadro(j - m, j + m, 1, 2, '#8fb2bb'); quadro(j - .03, j + .03, 1, 2, '#fff'); }
  caixa(-.5, -.35, -1.5, c + .1, 0, 2.1, COR.muro);
  // vaso com planta
  const planta = (x, y, k) => { caixa(x - .17, x + .17, y - .17, y + .17, 0, .4, COR.vaso); [[0, .85, .34, .85], [-.17, .68, .25, 1], [.17, .7, .25, .92], [0, .62, .25, 1.12]].forEach(([dx, z, r, t]) => { const q = P(x + dx, y, z); ctx.fillStyle = tom(COR.folha, t); ctx.beginPath(); ctx.arc(q[0], q[1], r * s * k, 0, 7); ctx.fill(); }); };
  planta(-.08, c - .35, 1);

  const pilar = (x, y, i, k = 1) => { const t = suave(e.pilares * 1.9 - i * .3) * k; if (t > 0) caixa(x - .075, x + .075, y - .075, y + .075, 0, (zt(y) - .02) * t, COR.madeira); };
  const meioL = l > 6, meioC = c > 6, kl = suave((l - 6) / .4), kc = suave((c - 6) / .4);   // vão maior que 6 m pede coluna no meio
  pilar(.08, c - .1, 2); if (meioL) pilar(l / 2, c - .1, 2.5, kl); pilar(l - .08, c - .1, 3); if (meioC) pilar(.08, c / 2, 1, kc); pilar(.08, .1, 0);

  // rede armada entre os pilares da esquerda
  if (e.rede > 0) {
    const n = 22, ya = .25, yb = meioC ? c / 2 - .1 : c - .3, pt = i => { const u = i / n, k = Math.sin(u * Math.PI), z = 1.75 - Math.sqrt(k) * 1.15 * suave(e.rede); return [ya + (yb - ya) * u, z, .06 + .42 * k ** .6]; };
    for (let i = 0; i < n; i++) { const [y1, z1, w1] = pt(i), [y2, z2, w2] = pt(i + 1), cx = .5; for (let j = 0; j < 5; j++) { const f = k => k / 5 * 2 - 1, b = v => Math.abs(v) ** 2 * .22; face([[cx + f(j) * w1, y1, z1 + b(f(j))], [cx + f(j + 1) * w1, y1, z1 + b(f(j + 1))], [cx + f(j + 1) * w2, y2, z2 + b(f(j + 1))], [cx + f(j) * w2, y2, z2 + b(f(j))]], j % 2 ? '#c9502f' : '#f5d193', lim(e.rede * 3)); } }
  }
  // carro popular: 4 m x 1,7 m. frota: [{ x: lugar de 0 a 1, t: entrada de 0 a 1 }]
  const frota = (e.frota || Array.from({ length: e.carros }, (_, i) => ({ x: (i + .5) / e.carros, t: e.carro }))).filter(k => k.t > 0);
  for (const { x: vaga, t: entra } of frota) {
    const dy = (1 - suave(entra)) * -5, cx = l * vaga, ya = Math.max(.25, Math.min(.6, (c - 4) / 2)) + dy, yb = ya + 4, xa = cx - .85, xb = cx + .85, al = lim(entra * 3);
    face([[xa - .05, ya - .05, 0], [xb + .15, ya - .05, 0], [xb + .15, yb, 0], [xa - .05, yb, 0]], 'rgba(44,32,27,.35)', al);
    const q = (f, t, z, r = 0) => [[xa + r, f, z], [xb - r, f, z], [xb - r, t, z], [xa + r, t, z]];
    solido(q(ya, yb, .28), q(ya + .06, yb - .05, .82, .05), COR.carro, al);
    solido(q(ya + 1.02, yb - .35, .82, .07), q(ya + 1.65, yb - .85, 1.42, .24), COR.vidro, al);
    solido(q(ya + 1.62, yb - .83, 1.42, .23), q(ya + 1.7, yb - .9, 1.48, .26), COR.carro, al);
    face([[xa + .08, ya - .004, .5], [xa + .42, ya - .004, .5], [xa + .42, ya + .02, .68], [xa + .08, ya + .02, .68]], '#f5d193', al);
    face([[xb - .42, ya - .004, .5], [xb - .08, ya - .004, .5], [xb - .08, ya + .02, .68], [xb - .42, ya + .02, .68]], '#f5d193', al);
    face([[xa + .5, ya - .004, .36], [xb - .5, ya - .004, .36], [xb - .5, ya + .01, .56], [xa + .5, ya + .01, .56]], tom(COR.vidro, 1.2), al);
    for (const yr of [ya + .78, yb - .78]) for (const [r, cor] of [[.33, '#2a2422'], [.17, '#b9b2a6']]) face(Array.from({ length: 20 }, (_, i) => [xb + .012, yr + Math.cos(i * Math.PI / 10) * r, .33 + Math.sin(i * Math.PI / 10) * r]), cor, al);
  }
  if (meioC) pilar(l - .08, c / 2, 2, kc); if (meioL) pilar(l / 2, .1, .5, kl); pilar(l - .08, .1, 1);

  // vigas, caibros e ripas descem até o lugar
  const v = i => suave(e.vigas * 2.2 - i * .3), queda = t => (1 - t) * 1.1;
  const viga = (i, f) => { const t = v(i); if (t > 0) f(queda(t), lim(t * 1.6)); };
  viga(1, (d, al) => caida(-.25, l + .25, c - .18, c - .04, -.02 + d, .2, COR.madeira, al));
  viga(2, (d, al) => caida(.01, .15, -.3, c, d, .2, COR.madeira, al));
  viga(3, (d, al) => caida(l - .15, l - .01, -.3, c, d, .2, COR.madeira, al));
  viga(0, (d, al) => caida(-.25, l + .25, .03, .17, -.02 + d, .22, COR.madeira, al));
  const nc = Math.max(3, Math.round(l / .6) + 1);
  for (let i = 0; i < nc; i++) { const t = suave(e.ripas * 2 - i / nc); if (t > 0) { const x = i / (nc - 1) * (l - .06); caida(x, x + .07, -.35, c, .2 + queda(t) * .6, .09, tom2(COR.madeira, 1.12), lim(t * 1.6)); } }
  const nr = Math.round((c + .3) / .4);
  if (e.telhas < 1) for (let i = nr; i >= 0; i--) { const t = suave(e.ripas * 2 - .7 - (i / nr) * .3); if (t > 0) { const y = -.33 + i * .4; if (y < c) caida(-.28, l + .28, y, y + .05, .29, .04, tom2(COR.madeira, 1.25), lim(t * 1.6)); } }

  // telhas: fileiras de baixo para cima
  const nt = Math.ceil((c + .42) / .42), nx = Math.round((l + .6) / .24), lx = (l + .6) / nx;
  for (let r = nt - 1; r >= 0; r--) {
    const t = suave(e.telhas * (1 + 5 / nt) * nt / 5 - r / 5); if (t <= 0) continue;
    const ya = -.42 + r * .42, yb = Math.min(ya + .46, c), d = .34 + (1 - t) * .7, al = lim(t * 1.8);
    face([[-.3, ya, zt(ya) + d], [l + .3, ya, zt(ya) + d], [l + .3, yb, zt(yb) + d], [-.3, yb, zt(yb) + d]], tom(COR.telha, .78), al);
    for (let i = 0; i < nx; i++) {
      const x = -.3 + i * lx, k = .94 + ((i * 7 + r * 13) % 9) / 9 * .13, za = zt(ya) + d + .03, zb = zt(yb) + d;
      const b = [0, .2, .5, .8, 1].map(f => [x + f * lx, Math.sin(f * Math.PI) * .1]);
      if (r === 0) face([...b.map(([X, z]) => [X, ya, za + z]), [x + lx, ya, za - .05], [x, ya, za - .05]], tom(COR.telha, .62), al);
      for (let j = 0; j < 4; j++) face([[b[j][0], ya, za + b[j][1]], [b[j + 1][0], ya, za + b[j + 1][1]], [b[j + 1][0], yb, zb + b[j + 1][1]], [b[j][0], yb, zb + b[j][1]]], tom(COR.telha, k * [1.16, 1.07, .92, .76][j]), al);
    }
  }
  planta(l + .62, c - .25, 1);

  // cotas de largura e comprimento
  if (e.cotas > 0) {
    const t = suave(e.cotas), f = Math.max(e.letra || 13, s * .3), num = n => n.toLocaleString('pt-BR') + ' m';
    const cota = (A, B, tx, lado) => {
      const M = A.map((q, i) => q + (B[i] - q) * t), p0 = P(...A), p1 = P(...M);
      ctx.globalAlpha = 1; ctx.strokeStyle = COR.tinta; ctx.lineWidth = Math.max(2, s * .045); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(...p0); ctx.lineTo(...p1); ctx.stroke();
      for (const q of [A, M]) { const r = lado === 'l' ? [P(q[0], q[1] - .16, 0), P(q[0], q[1] + .16, 0)] : [P(q[0] - .16, q[1], 0), P(q[0] + .16, q[1], 0)]; ctx.beginPath(); ctx.moveTo(...r[0]); ctx.lineTo(...r[1]); ctx.stroke(); }
      ctx.font = `700 ${f}px Inter,system-ui,sans-serif`; const w = ctx.measureText(tx).width + f * 1.1, m = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      ctx.globalAlpha = lim(t * 2 - .8); ctx.fillStyle = COR.tinta; ctx.beginPath(); ctx.roundRect(m[0] - w / 2, m[1] - f * .85, w, f * 1.7, f * .4); ctx.fill();
      ctx.fillStyle = '#faf3e0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tx, m[0], m[1] + f * .06); ctx.globalAlpha = 1;
    };
    const m = e.rotulo || o;
    cota([0, -.85, 0], [l, -.85, 0], num(m.l), 'l'); cota([l + .72, 0, 0], [l + .72, c, 0], num(m.c), 'c');
  }
  return { P, s, zt };
}
const tom2 = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = x => Math.min(255, Math.round(x * k)).toString(16).padStart(2, '0'); return '#' + f(n >> 16) + f(n >> 8 & 255) + f(n & 255); };
// Ajusta o canvas à tela e desenha
const pinta = (cv, o) => { const d = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * d), H = Math.round(cv.clientHeight * d); if (!W) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const g = cv.getContext('2d'); g.clearRect(0, 0, W, H); return desenhaCoberta(g, W, H, o); };
// Quantos carros cabem
const vagas = (l, c) => c >= 4.5 ? Math.min(3, Math.floor(l / 2.5)) : 0;
