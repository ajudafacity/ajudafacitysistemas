# Manual Facity - Espelho Docusaurus

Espelho automático do [Manual Facity](https://manual.facity.com.br) para uso como base de conhecimento da IA de suporte. O site público deste espelho fica em [manual.facitydelivery.com](https://manual.facitydelivery.com).

## 🔄 Sincronização

O sync lê a fonte pública do manual e gera os docs do Docusaurus:

1. **Astro** (`/api/artigos.json`) — destino da migração (prévia: [manual-facity.pages.dev](https://manual-facity.pages.dev))
2. **WordPress GraphQL** (`/graphql`) — fonte atual, usada enquanto a API Astro não estiver no ar

Com `SYNC_SOURCE=auto` (padrão), o script tenta Astro e, se `/api/artigos.json` não responder 200 com JSON válido, cai no WordPress. Assim nada quebra antes nem depois da troca de domínio de `manual.facity.com.br`.

Gatilhos:

- **Diariamente** às 06:00 UTC (03:00 Brasília)
- **Por push** na branch `main`
- **Por disparo manual** no GitHub Actions (`sync_source`: auto/astro/wordpress)
- **Por webhook** (`repository_dispatch`: `wordpress_*`, `astro_*`, `manual_sync`)

### Variáveis

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `SYNC_SOURCE` | `auto` | `auto` \| `astro` \| `wordpress` |
| `MANUAL_SOURCE_URL` | `https://manual.facity.com.br` | Base da API Astro (`/api/artigos.json`) |

No GitHub Actions, `MANUAL_SOURCE_URL` pode ser sobrescrita pela Actions variable `MANUAL_SOURCE_URL` (útil para apontar à prévia `https://manual-facity.pages.dev` antes do cutover).

### Executar sincronização local

```bash
npm install
npm run sync                 # auto
npm run sync:wordpress       # força GraphQL
npm run sync:astro           # força /api/artigos.json
npm run build
npm run serve
```

### Testar a fonte Astro antes do endpoint existir

```bash
npm run generate-astro-fixture   # gera scripts/fixtures/artigos.json a partir do WP
npm run serve-astro-fixture      # http://127.0.0.1:8765/api/artigos.json
MANUAL_SOURCE_URL=http://127.0.0.1:8765 SYNC_SOURCE=astro npm run sync
```

## 📁 Estrutura

```
docs/
├── intro.md
├── comece-por-aqui/
├── operacao-diaria/
├── vendas-e-pedidos/
├── cardapio-e-produtos/
├── aplicativos/
├── configuracoes/
├── equipe-e-usuarios/
├── impressao/
├── relatorios/
└── divulgacao-e-integracoes/

scripts/
├── sync-wordpress.js           # Sync Astro/WordPress → Docusaurus
├── category-mapping.js         # Mapeamento de áreas
├── generate-astro-fixture.js   # Fixture do contrato /api/artigos.json
└── serve-astro-fixture.js      # Servidor local do fixture

static/
├── llms.txt                    # Índice para IA
└── llms-full.txt               # Conteúdo completo para IA (inclui facity-ia-ref)
```

## 🗂️ Organização por área

Os artigos vão para pastas por área da Central de Ajuda. Com `wp_id` preenchido, o arquivo continua `wp-{id}.mdx` (sem duplicar/renomear). Artigos novos sem `wp_id` usam o `slug`.

O bloco oculto `<div class="facity-ia-ref">` (referência técnica da IA) é preservado: na fonte Astro ele pode vir em `ia_ref_html` e é reinserido no conteúdo no mesmo formato de hoje.

O mapeamento está em `scripts/category-mapping.js`.

## 🤖 Arquivos para IA

- `/llms.txt` - Índice organizado por área com links
- `/llms-full.txt` - Conteúdo completo em texto (inclui o bloco `facity-ia-ref`)

## 🔧 Manutenção

### Reativar workflow desativado

1. Vá em **Actions** no repositório
2. Selecione "Sincronização e Deploy do Manual Facity"
3. Clique em **Enable workflow**

### Webhook de publicação

```bash
curl -X POST \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  https://api.github.com/repos/ajudafacity/ajudafacitysistemas/dispatches \
  -d '{"event_type":"astro_publish","client_payload":{"slug":"meu-artigo"}}'
```

O token precisa de permissão `repo` ou `public_repo`.

### Cutover do domínio

Quando `manual.facity.com.br` apontar para o Astro e `/api/artigos.json` estiver no ar, o sync em `auto` passa a usar Astro sozinho. Até lá, o fallback GraphQL permanece.

## 📝 Licença

Conteúdo © Facity Sistemas. Este repositório é um espelho automático do manual oficial.
