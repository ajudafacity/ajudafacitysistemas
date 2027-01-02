#!/usr/bin/env node
/**
 * Validação local do site de redirecionamento:
 * - cobre URLs antigas vs mapa gerado
 * - amostra de 10 destinos no manual oficial (HTTP 200)
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const MAP_FILE = path.join(ROOT, 'redirect-map.json');
const DOCS_DIR = path.join(ROOT, 'docs');
const REDIRECTS_META_FILE = path.join(ROOT, 'redirects-meta.json');

function walkDocs(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkDocs(full, results);
    else if (/^wp-\d+\.(mdx|md)$/.test(entry.name)) results.push(full);
  }
  return results;
}

function headStatus(url) {
  return new Promise((resolve) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.request(url, { method: 'GET', headers: { 'User-Agent': 'redirect-validator' } }, (res) => {
      // Seguir um redirect
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = new URL(res.headers.location, url).toString();
        res.resume();
        headStatus(next).then(resolve);
        return;
      }
      res.resume();
      resolve({ url, status: res.statusCode });
    });
    req.on('error', (err) => resolve({ url, status: 0, error: err.message }));
    req.end();
  });
}

async function main() {
  if (!fs.existsSync(MAP_FILE)) {
    throw new Error('redirect-map.json não encontrado. Rode npm run generate-redirect-site antes.');
  }

  const map = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
  const fromSet = new Set(map.redirects.map((r) => r.from));

  const expected = new Set();

  for (const file of walkDocs(DOCS_DIR)) {
    const base = path.basename(file);
    const id = base.match(/^wp-(\d+)\./)[1];
    const relDir = path.relative(DOCS_DIR, path.dirname(file)).replace(/\\/g, '/');
    expected.add(`/docs/${relDir}/wp-${id}`);
  }

  for (const dir of fs.readdirSync(DOCS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    expected.add(`/docs/category/${dir.name}`);
  }

  expected.add('/');
  expected.add('/docs/intro');
  expected.add('/docs');
  expected.add('/search');
  expected.add('/markdown-page');

  if (fs.existsSync(REDIRECTS_META_FILE)) {
    const meta = JSON.parse(fs.readFileSync(REDIRECTS_META_FILE, 'utf8'));
    for (const item of meta) expected.add(item.from.replace(/\/$/, '') || '/');
  }

  const missing = [...expected].filter((u) => !fromSet.has(u)).sort();
  const covered = expected.size - missing.length;

  console.log('Cobertura de URLs antigas:');
  console.log(`  esperadas: ${expected.size}`);
  console.log(`  no mapa:   ${map.redirects.length}`);
  console.log(`  cobertas:  ${covered}/${expected.size}`);
  if (missing.length) {
    console.log('  faltando:', missing.slice(0, 20));
    throw new Error(`${missing.length} URLs esperadas sem redirect`);
  }

  // Amostra de 10 destinos de artigo (não home)
  const articleTargets = [
    ...new Map(
      map.redirects
        .filter((r) => r.to.startsWith('https://manual.facity.com.br/') && !r.to.endsWith('manual.facity.com.br/') && !r.to.includes('/area/'))
        .map((r) => [r.to, r])
    ).values(),
  ].slice(0, 10);

  if (articleTargets.length < 10) {
    throw new Error(`Amostra insuficiente de artigos: ${articleTargets.length}`);
  }

  console.log('\nAmostra de 10 redirecionamentos (destino deve responder 200):');
  let failures = 0;
  for (const item of articleTargets) {
    const result = await headStatus(item.to);
    const ok = result.status === 200;
    if (!ok) failures++;
    console.log(`  ${ok ? '✅' : '❌'} ${item.from} → ${item.to} [${result.status}]`);
  }

  if (failures) {
    throw new Error(`${failures} destinos da amostra não retornaram 200`);
  }

  console.log('\n✅ Validação OK');
  console.log(JSON.stringify({ expected: expected.size, mapped: map.redirects.length, sampleChecked: articleTargets.length }, null, 2));
}

main().catch((err) => {
  console.error('❌', err.message);
  process.exit(1);
});
