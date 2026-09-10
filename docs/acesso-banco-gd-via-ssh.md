# Acesso ao banco da GD via SSH

Este acesso usa uma chave SSH dedicada e mantém o PostgreSQL restrito ao servidor. A porta do banco **não fica exposta à internet**.

## Pré-requisitos desta máquina

- Chave privada: `~/.ssh/gd_db_tunnel`
- Chave pública: `~/.ssh/gd_db_tunnel.pub`
- Fingerprint esperado: `SHA256:uillZt+LH/t27xvF1SDw1jXTMKhpCnxEyE08lZ3budc`
- Alias configurado em `~/.ssh/config`: `gd-db-tunnel`

Nunca copie a chave privada para o repositório, mensagens ou tickets.

## Abrir o túnel

Execute em um terminal e mantenha o processo aberto:

```bash
ssh -N gd-db-tunnel
```

Em outro terminal, valide:

```bash
pg_isready -h 127.0.0.1 -p 15432
```

O resultado esperado é `127.0.0.1:15432 - accepting connections`.

As ferramentas locais devem se conectar a `127.0.0.1:15432`. Usuário, senha e nome do banco continuam vindo do gerenciador de segredos ou do `.env` local; eles não são documentados aqui.

## Como funciona no servidor

O container `gd-db-loopback-proxy` encaminha:

```text
127.0.0.1:15432 no host -> ambient1_gd-database:5432 na rede easypanel-ambient1
```

Ele usa a imagem `alpine/socat:1.8.0.3`, reinicia automaticamente e publica a porta somente no loopback do servidor.

## Diagnóstico

Verificar o acesso SSH:

```bash
ssh -o ClearAllForwardings=yes gd-db-tunnel 'printf connected'
```

Verificar o proxy remoto:

```bash
ssh -o ClearAllForwardings=yes gd-db-tunnel "docker ps --filter name='^/gd-db-loopback-proxy$' --format '{{.Names}} {{.Status}} {{.Ports}}'"
```

Verificar se a porta remota continua restrita ao loopback:

```bash
ssh -o ClearAllForwardings=yes gd-db-tunnel "ss -ltnp | grep '127.0.0.1:15432'"
```

Se a porta local já estiver ocupada, descubra o processo antes de encerrar qualquer coisa:

```bash
lsof -nP -iTCP:15432 -sTCP:LISTEN
```

## Encerrar o túnel

No terminal onde `ssh -N gd-db-tunnel` está rodando, pressione `Ctrl+C`. Isso encerra somente o encaminhamento local; o banco e o proxy remoto continuam ativos.
