# Fixtures do sync Astro

`artigos.json` é gerado a partir do WordPress atual e segue o contrato de `/api/artigos.json`.

```bash
npm run generate-astro-fixture
npm run serve-astro-fixture
MANUAL_SOURCE_URL=http://127.0.0.1:8765 SYNC_SOURCE=astro npm run sync
```

O arquivo grande `artigos.json` fica fora do git (ver `.gitignore`).
