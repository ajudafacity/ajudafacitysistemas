# Manual Facity - Espelho Docusaurus

Espelho automático do [Manual Facity](https://manual.facity.com.br) para uso como base de conhecimento da IA de suporte.

## 🔄 Sincronização

O site é sincronizado automaticamente com o WordPress:

- **Diariamente** às 06:00 UTC (03:00 Brasília)
- **Por push** na branch `main`
- **Por disparo manual** no GitHub Actions
- **Por webhook** do WordPress (via `repository_dispatch`)

### Executar sincronização local

```bash
npm install
npm run sync
npm run build
npm run serve
```

## 📁 Estrutura

```
docs/
├── intro.md                    # Página inicial
├── primeiros-passos/           # Tutoriais iniciais
├── painel-administrativo/      # Cardápio, configurações, equipe
├── facity-pos/                 # Caixa, vendas, mesas, delivery
├── app-garcom/                 # App dos garçons
├── link-de-delivery/           # Cardápio digital online
├── resolver-problemas/         # Troubleshooting
└── perguntas-frequentes/       # FAQ

scripts/
├── sync-wordpress.js           # Script principal de sincronização
└── category-mapping.js         # Mapeamento de categorias/sistemas

static/
├── llms.txt                    # Índice para IA
└── llms-full.txt               # Conteúdo completo para IA
```

## 🗂️ Organização por Sistema

Os artigos são organizados por sistema (não pela categoria do WordPress):

| Sistema | Descrição |
|---------|-----------|
| Primeiros passos | Configuração inicial e primeira venda |
| Painel administrativo | Cardápio, loja, equipe, relatórios |
| Facity POS | Caixa, vendas, mesas, delivery |
| App Garçom | Instalação e uso do app |
| Link de Delivery | Cardápio digital online |
| Resolver problemas | Troubleshooting |
| Perguntas frequentes | FAQ |

O mapeamento está em `scripts/category-mapping.js` e pode ser editado facilmente.

## 🤖 Arquivos para IA

- `/llms.txt` - Índice organizado por sistema com links
- `/llms-full.txt` - Conteúdo completo em texto/markdown

## 🔧 Manutenção

### Reativar workflow desativado

Se o GitHub desativar o workflow por inatividade:

1. Vá em **Actions** no repositório
2. Selecione "Sincronização e Deploy do Manual Facity"
3. Clique em **Enable workflow**

### Configurar webhook do WordPress

Para sincronizar ao publicar um artigo:

```bash
# No servidor WordPress ou via plugin de webhooks
curl -X POST \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  https://api.github.com/repos/ajudafacity/ajudafacitysistemas/dispatches \
  -d '{"event_type":"wordpress_publish","client_payload":{"post_id":"123"}}'
```

O token precisa de permissão `repo` ou `public_repo`.

## 📝 Licença

Conteúdo © Facity Sistemas. Este repositório é um espelho automático do manual oficial.
