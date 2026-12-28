// Peças da LP: faixa de preço, critérios, formulário, eventos e WhatsApp.
const GD = {
  // Quem recebe é o server.js, que repassa ao GD. Vazio = prévia, nada é enviado.
  endpoint: '/api/lead',
  // Id do pixel da GD no Meta. Vazio = nenhum evento sai da página.
  pixel: '2250753118862120',
  whatsapp: '5585981473078',
  // [até quantos m², preço mínimo, preço máximo]. Revisto em 28/12/2026.
  faixas: [[10, 3800, 7100], [15, 6300, 7700], [20, 6600, 8800], [30, 8000, 10400], [40, 9900, 12400], [50, 13000, 14500]],
  cidades: ['Fortaleza', 'Itaitinga', 'Caucaia', 'Aquiraz', 'Eusébio', 'Pacajus', 'Horizonte', 'Maracanaú', 'Pacatuba', 'Cascavel', 'Maranguape', 'Outra cidade'],
  // Contam para "orçamento qualificado".
  foco: ['Fortaleza', 'Itaitinga', 'Caucaia', 'Aquiraz', 'Eusébio', 'Pacajus', 'Cascavel'],
  tipos: ['Garagem', 'Quintal ou varanda', 'Pergolado', 'Caramanchão', 'Ainda não sei'],
  prazos: [['mes', 'Neste mês'], ['3meses', 'Em até 3 meses'], ['depois', 'Mais para a frente'], ['pesquisa', 'Só pesquisando preço']],
};
const reais = n => 'R$\u00a0' + n.toLocaleString('pt-BR');
const metros = n => n.toLocaleString('pt-BR') + '\u00a0m';
const deAte = f => `${reais(f[0])} a\u00a0${f[1].toLocaleString('pt-BR')}`;
const faixa = m2 => { const f = m2 > 0 && GD.faixas.find(x => m2 <= x[0]); return f ? [f[1], f[2]] : null; };
const $ = (s, r = document) => r.querySelector(s);
const opcoes = (nome, lista) => `<div class="op">${lista.map(([v, t], i) => `<label><input type="radio" id="${nome}-${i}" name="${nome}" value="${v}"><span>${t}</span></label>`).join('')}</div>`;

const campos = {
  tipo: () => `<fieldset data-c="tipo"><legend>O que você quer cobrir?</legend>${opcoes('tipo', GD.tipos.map(t => [t, t]))}</fieldset>`,
  cidade: () => `<div data-c="cidade"><label class="t" for="cidade">Em qual cidade?</label><select id="cidade" name="cidade"><option value="">Escolha</option>${GD.cidades.map(c => `<option>${c}</option>`).join('')}</select></div>`,
  prazo: () => `<fieldset data-c="prazo"><legend>Quando você quer fazer?</legend>${opcoes('prazo', GD.prazos)}</fieldset>`,
  contato: () => `<div class="dois"><div data-c="nome"><label class="t" for="nome">Como você gostaria de ser chamado?</label><input type="text" id="nome" name="nome" autocomplete="nickname" maxlength="80"></div><div data-c="fone"><label class="t" for="fone">Seu WhatsApp</label><input type="tel" id="fone" name="fone" autocomplete="tel-national" inputmode="numeric" placeholder="(85) 99999-9999"></div></div>`,
};
const erros = {
  tipo: 'Escolha uma opção.', cidade: 'Escolha a cidade da obra.',
  outra: 'Escreva o nome da cidade.', prazo: 'Escolha um prazo.', nome: 'Diga como você gostaria de ser chamado.', fone: 'Confira o celular com DDD, por exemplo (85) 99999-9999.',
};
// Aceita número colado com +55 ou com 0 na frente. 55 também é DDD: só sai quando sobram dígitos.
const digitos = v => { let d = v.replace(/\D/g, ''); if (d.length > 11 && d.startsWith('55')) d = d.slice(2); return d.replace(/^0+/, '').slice(0, 11); };
const mascara = v => { const d = digitos(v); return d.length > 7 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d; };

function valido(form, nome) {
  const v = new FormData(form).get(nome) || '';
  if (nome === 'nome' || nome === 'outra') return v.trim().length > 1 && /\p{L}/u.test(v);   // mesma regra do GD
  if (nome === 'fone') return /^\d{2}9\d{8}$/.test(digitos(v));
  return v !== '';
}
const limpa = c => { $('.err', c)?.remove(); c.querySelectorAll('[aria-invalid]').forEach(i => { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); }); };
function confere(form, nomes) {
  let primeiro;
  for (const n of nomes) {
    const c = $(`[data-c=${n}]`, form); if (!c || c.hidden) continue;
    limpa(c);
    if (valido(form, n)) continue;
    c.insertAdjacentHTML('beforeend', `<p class="err" id="err-${n}" role="alert">${erros[n]}</p>`);
    c.querySelectorAll('input,select').forEach(i => { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', 'err-' + n); });
    primeiro ??= $('input,select', c);
  }
  primeiro?.focus();
  return !primeiro;
}
// A visita: um id sorteado, o anúncio que trouxe e os passos já contados. Fica só nesta aba.
// O anúncio fica guardado porque o endereço perde os parâmetros quando a pessoa vai à privacidade e volta.
const visita = (() => {
  const p = new URLSearchParams(location.search), rastro = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'ad_id']) if (p.get(k)) rastro[k] = p.get(k);
  let v; try { v = JSON.parse(sessionStorage.getItem('gd-visita')); } catch {}
  const outroClique = rastro.fbclid && rastro.fbclid !== v?.rastro.fbclid || rastro.ad_id && rastro.ad_id !== v?.rastro.ad_id;
  if (!v || outroClique) v = { id: Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join(''), rastro, feitos: [] };
  return v;
})();
const guardaVisita = () => { try { sessionStorage.setItem('gd-visita', JSON.stringify(visita)); } catch {} };
guardaVisita();
// Cada passo conta uma vez por visita. Os nomes se repetem em src/services/leads/pagina.ts, no GD.
function registra(tipo, dados = {}) {
  if (!GD.endpoint || visita.feitos.includes(tipo)) return;
  visita.feitos.push(tipo); guardaVisita();
  try { navigator.sendBeacon('api/passo', new Blob([JSON.stringify({ visita_id: visita.id, tipo, dados })], { type: 'application/json' })); } catch {}
}
document.addEventListener('click', e => { if (e.target.closest('a[href^="https://wa.me/"]')) registra('WHATSAPP', { onde: /obrigado/.test(location.pathname) ? 'obrigado' : 'pagina' }); });
// O que chega ao GD junto do lead. O GD recalcula o que importa.
function monta(form, versao, extra = {}) {
  const d = Object.fromEntries(new FormData(form));
  const { largura, comprimento } = extra, m2 = largura * comprimento, biscoito = n => document.cookie.match(`(?:^|; )${n}=([^;]*)`)?.[1];
  const rastro = { ...visita.rastro, visita_id: visita.id };
  if (biscoito('_fbp')) rastro.fbp = biscoito('_fbp'); if (biscoito('_fbc')) rastro.fbc = biscoito('_fbc');
  return {
    versao, tipo: d.tipo, largura, comprimento, m2, cidade: d.cidade === 'Outra cidade' ? d.outra.trim() : d.cidade, prazo: d.prazo,
    empresa: d.empresa, nome: d.nome.trim(), whatsapp: '55' + digitos(d.fone), faixa_vista: extra.faixa || null,
    qualificado: GD.foco.includes(d.cidade) && ['mes', '3meses'].includes(d.prazo) && m2 > 0,
    codigo: Array.from(crypto.getRandomValues(new Uint8Array(4)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join(''),   // liga a conversa ao pedido
    event_id: 'gd-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), ...rastro,
  };
}
const texto = l => (`Oi! Sou ${l.nome} e quero um orçamento.\n${l.tipo === 'Ainda não sei' ? 'Coberta' : l.tipo}, ${metros(l.largura)} de largura por ${metros(l.comprimento)} de comprimento, em ${l.cidade}.\nPrazo: ${GD.prazos.find(p => p[0] === l.prazo)[1].toLowerCase()}.` + (l.faixa_vista ? `\nVi a faixa de ${reais(l.faixa_vista[0])} a ${reais(l.faixa_vista[1])}.` : '') + `\nPedido ${l.codigo}`).replace(/\u00a0/g, ' ');

async function envia(form, lead) {
  const bt = $('button[type=submit]', form); bt.disabled = true;
  if (GD.endpoint) {
    let status = 0;
    try {
      const r = await fetch(GD.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead) });
      status = r.status; if (!r.ok) throw 0;
    } catch {
      registra('ENVIO_FALHOU', { status });
      bt.disabled = false;
      $('.falha', form)?.remove();
      bt.insertAdjacentHTML('afterend', '<p class="err falha" role="alert">Não conseguimos enviar. Tente de novo ou chame no (85) 98147-3078.</p>');
      return;
    }
  }
  registra('PEDIDO');
  // A página de obrigado usa isto para o nome, o desenho, a mensagem e o Lead do pixel. Fica só nesta aba.
  try {
    sessionStorage.setItem('gd-pedido', JSON.stringify({ nome: lead.nome, tipo: lead.tipo, l: lead.largura, c: lead.comprimento, texto: texto(lead), event_id: lead.event_id }));
    sessionStorage.removeItem('gd');
  } catch {}
  addEventListener('pageshow', e => { if (e.persisted) location.reload(); });   // voltou do obrigado: formulário novo, sem reenviar
  location.assign('obrigado');
}
document.addEventListener('input', e => { if (e.target.id === 'fone') e.target.value = mascara(e.target.value); });
document.addEventListener('change', e => { const c = e.target.closest('[data-c]'); if (c) limpa(c); });

// Blocos repetidos
const blocos = {
  topo: `<header class="topo w"><img src="img/logo.webp" alt="Grand Design" width="55" height="56"><a href="https://wa.me/${GD.whatsapp}?text=${encodeURIComponent('Oi! Vim pelo site e quero um orçamento.')}" target="_blank" rel="noopener">(85) 98147-3078</a></header>`,
  cidades: `<dl class="cid">${[['Itaitinga', 34], ['Caucaia', 25], ['Fortaleza', 19], ['Aquiraz', 9], ['Pacajus', 9], ['Eusébio', 7]].map(([c, n]) => `<div><dt>${c}</dt><dd><i style="width:${n / 34 * 100}%"></i></dd><dd>${n}</dd></div>`).join('')}</dl>`,
  duvidas: `<section class="sec w"><h2 style="margin-bottom:24px">Dúvidas comuns</h2><details><summary>Não sei a medida exata. Posso pedir?</summary><p>Pode. Sem trena, conte em passos largos: cada um dá perto de 1 metro. A medida certa é conferida antes da obra.</p></details><details><summary>Como posso pagar?</summary><p>No Pix ou parcelado no cartão. As condições vão no orçamento.</p></details><details><summary>Posso escolher a telha e a cor da madeira?</summary><p>Pode. As duas escolhas entram no orçamento, porque mudam o valor.</p></details><details><summary>O que faz o preço mudar?</summary><p>O tamanho, a telha, o tipo de apoio (na parede ou em colunas) e a distância.</p></details></section>`,
  rodape: `<footer class="rod"><div class="w"><span>Grand Design · cobertas, pergolados e caramanchões de madeira</span><span>(85) 98147-3078 · @grandesignce</span><a href="privacidade.html">Como usamos seus dados</a></div></footer>`,
};
document.querySelectorAll('[data-b]').forEach(e => { e.outerHTML = blocos[e.dataset.b]; });
document.querySelectorAll('[data-campo]').forEach(e => { e.outerHTML = campos[e.dataset.campo](); });

// Pixel do Meta: só carrega com o id preenchido. O Lead sai em obrigado.html, depois que o GD confirma o pedido.
if (GD.pixel && location.hostname === 'orcamento.grandesignce.com.br') {   // teste local não conta no Meta
  const q = window.fbq = function () { q.callMethod ? q.callMethod(...arguments) : q.queue.push(arguments); };
  Object.assign(q, { push: q, loaded: true, version: '2.0', queue: [] }); window._fbq ??= q;
  document.head.append(Object.assign(document.createElement('script'), { async: true, src: 'https://connect.facebook.net/en_US/fbevents.js' }));
  fbq('init', GD.pixel); fbq('track', 'PageView');
}
