// A razão vem da IA que já leu a conversa. Sugestão nunca encerra atendimento.
export function sugestaoPerda(razao: unknown) {
  if (typeof razao !== "string") return null
  const texto = razao.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  if (/nao (fechou|desistiu|adiou)|sem indic|nao ha|duvida|talvez|possivel/.test(texto)) return null
  const regras: [RegExp, string][] = [
    [/fechou com (outr|concorr)|contratou outr/, "Fechou com concorrente"],
    [/sem (dinheiro|condicoes financeiras|recursos)|nao tem dinheiro/, "Sem dinheiro agora"],
    [/achou caro|acima do (que esperava|orcamento)/, "Acima do que esperava"],
    [/desistiu da obra/, "Desistiu da obra"],
    [/adiou|sem previsao/, "Adiou / sem previsão"],
    [/fora da area de atendimento/, "Fora da área de atendimento"],
    [/servico que (a gd )?nao (faz|realiza)/, "Serviço que a GD não faz"],
  ]
  return regras.find(([padrao]) => padrao.test(texto))?.[1] ?? null
}
