#!/bin/bash

echo ""
echo "🚀 =========================================="
echo "   Deploy em Homologação - EasyPanel"
echo "=========================================="
echo ""

# O gatilho de implantação da homologação fica fora do repositório.
# Easypanel → sistema-gd-hml → Implantações → copiar o "Deploy webhook".
# Guardar no shell (ex.: ~/.zshrc): export GD_HML_DEPLOY_URL="..."
DEPLOY_URL="${GD_HML_DEPLOY_URL:-}"

if [ -z "$DEPLOY_URL" ]; then
    echo "❌ Defina GD_HML_DEPLOY_URL com o gatilho de implantação do sistema-gd-hml"
    exit 1
fi

if ! command -v curl &> /dev/null; then
    echo "❌ Erro: curl não está instalado"
    exit 1
fi

echo "⏳ Enviando requisição de deploy..."
echo ""

RESPONSE=$(curl -s -w "\n%{http_code}" -X GET "$DEPLOY_URL")
HTTP_CODE=$(echo "$RESPONSE" | tail -n1)

if [ "$HTTP_CODE" = "200" ]; then
    echo "✅ Deploy solicitado com sucesso!"
    echo ""
    echo "📋 Próximos passos:"
    echo "   1. Aguarde 2-3 minutos"
    echo "   2. Verifique o ambiente de homologação"
    echo "   3. Teste as funcionalidades modificadas"
else
    echo "⚠️  Resposta HTTP: $HTTP_CODE"
    echo "   O deploy pode não ter sido executado corretamente"
fi

echo ""
echo "=========================================="
echo ""