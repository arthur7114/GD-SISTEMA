# Administrador inicial do GD

O deploy e o seed padrão não executam `prisma/seed-users.ts`. Esse script inicializa papéis e acessos padrão. Sem `GD_BOOTSTRAP_EMAIL`, ele não cria usuários.

Para uma instalação nova, confirme primeiro o banco de destino e o endereço de e-mail com o responsável. Injete no processo de provisionamento, pelo gerenciador de segredos, as variáveis abaixo.

- `GD_BOOTSTRAP_EMAIL` recebe o endereço do novo administrador.
- `GD_BOOTSTRAP_PASSWORD` recebe uma senha aleatória exclusiva de pelo menos 16 caracteres e no máximo 72 bytes.
- `GD_BOOTSTRAP_NAME` é opcional.

Execute `npx tsx prisma/seed-users.ts` apenas no ambiente de provisionamento. Remova as variáveis após o uso. Não as inclua na imagem ou na configuração permanente da aplicação.

Se o e-mail já existir, o script não altera senha, estado ou papéis do usuário. Para uma conta já existente, use o fluxo normal de recuperação. Antes de trocar uma credencial antiga, confirme que o titular controla o e-mail e que há outro administrador com acesso verificado. Não altere o segredo global das sessões para trocar a senha de uma pessoa.
