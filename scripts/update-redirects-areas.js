#!/usr/bin/env node
/**
 * Atualiza redirects-meta.json (e redirects.json) para a organização por 10 áreas.
 *
 * Inclui, todos apontando direto para o caminho atual /docs/<area>/wp-ID:
 * - caminhos da main atual (/docs/<categoria-antiga>/<titulo>)
 * - caminhos do PR #8 antes das áreas (/docs/<sistema>/wp-ID)
 * - páginas /docs/category/... antigas (da main e do PR)
 *
 * O destino é resolvido de novo em tempo de build por scripts/resolve-redirects.js
 * (pelo wpId, ou por categoryTo quando a área de destino mudar).
 *
 * Uso: node scripts/update-redirects-areas.js <commit-do-PR-antes-das-areas>
 */
const fs = require('fs-extra');
const path = require('path');
const { execSync } = require('child_process');
const { findCurrentPathForWpId } = require('./resolve-redirects');

const ROOT = path.join(__dirname, '..');
const META = path.join(ROOT, 'redirects-meta.json');
const REDIRECTS = path.join(ROOT, 'redirects.json');
const prCommit = process.argv[2];
if (!prCommit) {
  console.error('Informe o commit do PR antes das áreas');
  process.exit(1);
}

const meta = fs.readJsonSync(META);
const byFrom = new Map(meta.map(m => [m.from, m]));

// Caminhos do PR por sistema: /docs/<sistema>/wp-ID
const prFiles = execSync(`git ls-tree -r --name-only ${prCommit} docs`, { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter(f => /^docs\/[^/]+\/wp-\d+\.mdx$/.test(f));
let addedPr = 0;
for (const f of prFiles) {
  const wpId = parseInt(f.match(/wp-(\d+)\.mdx$/)[1], 10);
  const from = '/' + f.replace(/\.mdx$/, '');
  const to = findCurrentPathForWpId(wpId);
  if (!to || to === from) continue;
  if (!byFrom.has(from)) {
    const item = { from, to, wpId };
    meta.push(item);
    byFrom.set(from, item);
    addedPr++;
  }
}

// Páginas de categoria antigas
const categoryRedirects = {
  // main atual
  '/docs/category/cadastros': '/docs/category/cardapio-e-produtos',
  '/docs/category/instalacao': '/docs/category/comece-por-aqui',
  '/docs/category/integracoes': '/docs/category/divulgacao-e-integracoes',
  '/docs/category/impressoras': '/docs/category/impressao',
  // sistemas do PR #8
  '/docs/category/primeiros-passos': '/docs/category/comece-por-aqui',
  '/docs/category/painel-administrativo': '/docs/intro',
  '/docs/category/facity-pos': '/docs/category/vendas-e-pedidos',
  '/docs/category/app-garcom': '/docs/category/aplicativos',
  '/docs/category/link-de-delivery': '/docs/category/aplicativos',
  '/docs/category/resolver-problemas': '/docs/category/impressao',
  '/docs/category/outros': '/docs/intro',
  '/docs/category/perguntas-frequentes': '/docs/intro',
};
let addedCat = 0;
for (const [from, to] of Object.entries(categoryRedirects)) {
  if (byFrom.has(from)) continue;
  const item = { from, to, wpId: null };
  const m = to.match(/^\/docs\/category\/(.+)$/);
  if (m) item.categoryTo = m[1];
  meta.push(item);
  byFrom.set(from, item);
  addedCat++;
}

// Atualiza destinos de artigos para o caminho atual
let updated = 0;
for (const item of meta) {
  if (!item.wpId) continue;
  const cur = findCurrentPathForWpId(item.wpId);
  if (cur && cur !== item.to) {
    item.to = cur;
    updated++;
  }
}

meta.sort((a, b) => a.from.localeCompare(b.from));
fs.writeJsonSync(META, meta, { spaces: 2 });
fs.writeJsonSync(REDIRECTS, meta.map(({ from, to }) => ({ from, to })), { spaces: 2 });
console.log({ total: meta.length, addedPr, addedCat, updated });
