// Compartilhada pelo endpoint do GD e pelo nó de entrada do 3078.
/** @param {{ telefone?: unknown, nome?: unknown, mensagem?: unknown, etiquetas?: string[] }} entrada */
export function operacional({ telefone, nome, mensagem, etiquetas = [] }) {
  const normal = valor => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  if (/@(g\.us|broadcast|newsletter)$/i.test(String(telefone))) return 'grupo'
  if (etiquetas.some(e => /^(fornecedor(es)?|parceir[oa]s?|intern[oa]|operacional|equipe|colaborador|grupo)$/.test(normal(e)))) return 'etiqueta'
  if (/^(contas a pagar|compras internas|setor de compras|equipe interna)\b/.test(normal(nome))) return 'interno'
  if (/\b(contratos ativos|equipamentos locados)\b[\s\S]{0,140}\b(coletar|coleta|retirada|liberados)\b/.test(normal(mensagem))) return 'locacao'
  if (/\b(somos fornecedores de|sou fornecedor de|segue (a )?(duplicata|nota fiscal) (referente|do pedido)|programacao (de|da) coleta)\b/.test(normal(mensagem))) return 'fornecedor'
  return null
}
