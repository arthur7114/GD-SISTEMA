# Corrigir integração de pedidos com o financeiro

## Objetivo
Gerar pedidos ao lançar a obra sem criar contas a pagar, exigindo confirmação dos dados financeiros ao integrar manualmente ou ao avançar para aguardando pagamento.

## Tarefas
- [ ] Remover a integração automática durante a criação da obra → verificar que os pedidos nascem como `NAO_INTEGRADO`.
- [ ] Aceitar fornecedor, emissão, vencimento, documento e observações na integração → verificar persistência na conta a pagar e no pedido.
- [ ] Exibir a confirmação financeira nos gatilhos “Integrar financeiro” e “Aguardando pagamento” → verificar ambos os fluxos na lista e no detalhe.
- [ ] Adicionar cobertura de regressão para criação e integração → verificar que o teste falha sem a correção e passa com ela.
- [ ] Identificar e estornar somente contas indevidas criadas ao lançar obras → revisar a seleção antes de executar e auditar o resultado.
- [ ] Executar Prisma validate/generate, tipos, lint, testes e checklist do projeto.

## Concluído quando
- [ ] Lançar obra não cria conta a pagar para seus pedidos.
- [ ] Os dois gatilhos de integração exigem e gravam os dados financeiros.
- [ ] Os registros indevidos existentes estão cancelados/estornados sem afetar contas legítimas.

## Nota
O estorno em produção só será executado depois de uma consulta somente leitura identificar IDs, origem, pagamentos e lançamentos associados.

## Resultado — 09/09/2026

- Implementada a remoção da integração na criação da obra e a confirmação financeira nos dois gatilhos, incluindo fornecedor e datas.
- Build, TypeScript, testes, Prisma validate/generate e lint dos arquivos alterados passaram. O checklist executou a verificação de segurança, mas parou no lint global por problemas preexistentes fora do escopo.
- Pedidos 297 e 303 estornados operacionalmente: contas 621 e 634 canceladas, sem pagamentos ou lançamentos bancários. Resultado verificado no banco.
- Contas já pagas e integrações manuais posteriores foram preservadas.
- Acesso SSH validado e procedimento registrado em `docs/operacao/acesso-banco-gd-via-ssh.md`.
