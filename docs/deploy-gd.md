# Repositório e deploy da GD

O repositório privado principal é `arthur7114/GD-SISTEMA`, na conta de Arthur.
O remoto local `origin` aponta para ele; `legacy` preserva a referência ao repositório anterior.
Branches, tags e histórico Git foram copiados. Issues, pull requests e configurações externas não fazem parte dessa cópia Git.

O serviço de produção `ambient1/sistema-gd` no Easypanel usa a branch `main` desse repositório.
Cada push na `main` executa `.github/workflows/deploy-production.yml`, que chama o gatilho de implantação do Easypanel por HTTPS.
O endereço completo fica exclusivamente no segredo de Actions `EASYPANEL_DEPLOY_URL`.

Para acompanhar: GitHub → Actions → Deploy GD production; depois Easypanel → sistema-gd → Implantações.
O sucesso do workflow confirma o acionamento; a conclusão do build deve ser verificada no Easypanel.
Também é possível executar o workflow manualmente pela opção Run workflow.

Se o token do gatilho for rotacionado no Easypanel, atualizar o segredo correspondente no GitHub.
