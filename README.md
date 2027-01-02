# Manual Facity (espelho aposentado)

Este repositório era o espelho Docusaurus do Manual Facity, publicado em [manual.facitydelivery.com](https://manual.facitydelivery.com).

**Aposentado em 02/01/2027.** O manual oficial é [https://manual.facity.com.br](https://manual.facity.com.br).

O GitHub Pages deste domínio agora serve apenas um **site estático de redirecionamento**: cada URL antiga aponta para o equivalente no manual Astro (artigos por `wp_id`, áreas em `/area/<slug>/`, demais para a home).

## O que ficou no repositório

- `docs/`, `scripts/sync-wordpress.js`, configs do Docusaurus e histórico Git permanecem como **arquivo histórico** (não apagados).
- A sincronização automática (cron diário, push e `repository_dispatch`) foi **desligada**.
- O deploy do Pages roda por **`workflow_dispatch`** e por **push na `main`** restrito aos paths `scripts/generate-redirect-site.js`, `redirect-map.json`, `.github/workflows/**` e `CNAME`.

## Gerar / validar o site de redirecionamento

```bash
npm run generate-redirect-site   # busca /api/artigos.json e gera build/ + redirect-map.json
npm run validate-redirect-site   # cobertura das URLs antigas + amostra HTTP 200
npm run serve                    # serve a pasta build/ localmente
```

Arquivos importantes:

| Arquivo | Função |
|---------|--------|
| `redirect-map.json` | Mapa versionado `from → to` para revisão |
| `scripts/generate-redirect-site.js` | Gera o mapa e o HTML em `build/` |
| `scripts/validate-redirect-site.js` | Validação local de cobertura e amostra |
| `CNAME` | `manual.facitydelivery.com` |
| `.github/workflows/sync-and-deploy.yml` | Deploy manual do site de redirect |

## Destinos

- Artigos (`/docs/<área>/wp-<id>` e redirects legados com `wpId`) → URL do artigo em `manual.facity.com.br` (match por `wp_id` via `/api/artigos.json`)
- Categorias/áreas → `https://manual.facity.com.br/area/<slug>/` (`impressao` → `impressora`)
- Home, `/docs/intro`, busca e sem equivalente → `https://manual.facity.com.br/`
- `llms.txt` / `llms-full.txt` → texto curto apontando para os arquivos do manual oficial
- `404.html` → home do manual oficial
- `robots.txt` → Allow, Sitemap do manual oficial
- `sitemap.xml` → vazio (não indexar este espelho)

## Licença

Conteúdo © Facity Sistemas. Manual oficial: [https://manual.facity.com.br](https://manual.facity.com.br).
