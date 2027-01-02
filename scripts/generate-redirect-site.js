#!/usr/bin/env node
/**
 * Gera o site estático de redirecionamento de manual.facitydelivery.com
 * para o manual oficial em https://manual.facity.com.br.
 *
 * Saídas:
 * - redirect-map.json (mapa versionado para revisão)
 * - build/ (HTML estático + CNAME + robots.txt + 404.html)
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const BUILD_DIR = path.join(ROOT, 'build');
const MAP_FILE = path.join(ROOT, 'redirect-map.json');
const REDIRECTS_META_FILE = path.join(ROOT, 'redirects-meta.json');
const CNAME_FILE = path.join(ROOT, 'CNAME');

const NEW_MANUAL = 'https://manual.facity.com.br';
const ARTIGOS_API = process.env.MANUAL_SOURCE_URL
  ? `${process.env.MANUAL_SOURCE_URL.replace(/\/$/, '')}/api/artigos.json`
  : `${NEW_MANUAL}/api/artigos.json`;

/** Slugs de área no Docusaurus → slug no Astro */
const AREA_SLUG_TO_ASTRO = {
  impressao: 'impressora',
};

function areaToAstroUrl(areaSlug) {
  const slug = AREA_SLUG_TO_ASTRO[areaSlug] || areaSlug;
  return `${NEW_MANUAL}/area/${slug}/`;
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, { headers: { Accept: 'application/json' } }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        fetchJson(res.headers.location).then(resolve, reject);
        res.resume();
        return;
      }
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} ao buscar ${url}`));
        res.resume();
        return;
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (err) {
          reject(new Error(`JSON inválido de ${url}: ${err.message}`));
        }
      });
    });
    req.on('error', reject);
  });
}

function walkDocs(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDocs(full, results);
    } else if (/^wp-\d+\.(mdx|md)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function rimraf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function normalizeFromPath(from) {
  let p = String(from || '').trim();
  if (!p.startsWith('/')) p = `/${p}`;
  // Remover barra final, exceto raiz
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeJs(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function redirectHtml(targetUrl) {
  const safeHref = escapeHtml(targetUrl);
  const safeJs = escapeJs(targetUrl);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta http-equiv="refresh" content="0; url=${safeHref}">
  <link rel="canonical" href="${safeHref}">
  <meta name="robots" content="noindex, follow">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Redirecionando para o Manual Facity</title>
  <script>location.replace("${safeJs}");</script>
</head>
<body>
  <p>Este espelho do manual foi aposentado. Continuando em <a href="${safeHref}">${safeHref}</a>.</p>
</body>
</html>
`;
}

function writeRedirectPage(fromPath, targetUrl) {
  const normalized = normalizeFromPath(fromPath);
  if (normalized === '/') {
    fs.writeFileSync(path.join(BUILD_DIR, 'index.html'), redirectHtml(targetUrl), 'utf8');
    return;
  }
  // Preferir path/index.html para GitHub Pages servir /path e /path/
  const outDir = path.join(BUILD_DIR, ...normalized.split('/').filter(Boolean));
  ensureDir(outDir);
  fs.writeFileSync(path.join(outDir, 'index.html'), redirectHtml(targetUrl), 'utf8');
  // Também gerar .html plano (trailingSlash: false do Docusaurus antigo)
  const flatHtml = path.join(BUILD_DIR, ...normalized.split('/').filter(Boolean)) + '.html';
  ensureDir(path.dirname(flatHtml));
  // Evitar conflito se flatHtml for um diretório (já criado acima): só escreve se não for dir
  if (!fs.existsSync(flatHtml) || fs.statSync(flatHtml).isFile()) {
    // Se outDir existe com mesmo nome base, o path.html fica ao lado do diretório — ok no FS
    try {
      fs.writeFileSync(flatHtml, redirectHtml(targetUrl), 'utf8');
    } catch (err) {
      // Em alguns FS path e path/ conflitam; index.html no diretório basta
      if (err.code !== 'EISDIR') throw err;
    }
  }
}

function writeTextRedirect(fileName, targetUrl, label) {
  const body = [
    `# ${label}`,
    `#`,
    `# Este espelho (manual.facitydelivery.com) foi aposentado em 02/01/2027.`,
    `# Manual oficial: ${NEW_MANUAL}`,
    `# Arquivo atualizado: ${targetUrl}`,
    `#`,
    targetUrl,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(BUILD_DIR, fileName), body, 'utf8');
}

function addMapping(map, from, to, reason) {
  const key = normalizeFromPath(from);
  if (map.has(key)) {
    const existing = map.get(key);
    if (existing.to !== to) {
      // Preferir destino com artigo (não home) se conflito
      if (existing.to === `${NEW_MANUAL}/` && to !== `${NEW_MANUAL}/`) {
        map.set(key, { from: key, to, reason });
      }
    }
    return;
  }
  map.set(key, { from: key, to, reason });
}

async function main() {
  console.log('🔎 Buscando artigos em', ARTIGOS_API);
  const payload = await fetchJson(ARTIGOS_API);
  const artigos = payload.artigos || [];
  if (!Array.isArray(artigos) || artigos.length === 0) {
    throw new Error('API de artigos vazia ou inválida');
  }

  const byWpId = new Map();
  for (const art of artigos) {
    if (art && art.wp_id != null) {
      byWpId.set(Number(art.wp_id), art);
    }
  }
  console.log(`📚 ${byWpId.size} artigos na API (count=${payload.count ?? artigos.length})`);

  const map = new Map();
  const stats = {
    docsMatched: 0,
    docsFallback: 0,
    categories: 0,
    legacyRedirects: 0,
    special: 0,
    apiArticles: byWpId.size,
  };

  // 1) Docs atuais wp-*.mdx
  const docFiles = walkDocs(DOCS_DIR);
  for (const file of docFiles) {
    const base = path.basename(file);
    const match = base.match(/^wp-(\d+)\./);
    if (!match) continue;
    const wpId = Number(match[1]);
    const relDir = path.relative(DOCS_DIR, path.dirname(file)).replace(/\\/g, '/');
    const from = `/docs/${relDir}/wp-${wpId}`;
    const art = byWpId.get(wpId);
    if (art && art.url) {
      addMapping(map, from, art.url, `artigo wp_id=${wpId}`);
      stats.docsMatched++;
    } else {
      addMapping(map, from, `${NEW_MANUAL}/`, `artigo sem equivalente wp_id=${wpId}`);
      stats.docsFallback++;
    }
  }

  // 2) Páginas de categoria/área atuais
  const areaDirs = fs.readdirSync(DOCS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  for (const area of areaDirs) {
    addMapping(map, `/docs/category/${area}`, areaToAstroUrl(area), `área ${area}`);
    stats.categories++;
  }

  // 3) Redirects históricos (redirects-meta.json)
  if (fs.existsSync(REDIRECTS_META_FILE)) {
    const meta = JSON.parse(fs.readFileSync(REDIRECTS_META_FILE, 'utf8'));
    for (const item of meta) {
      const from = item.from;
      let to = `${NEW_MANUAL}/`;
      let reason = 'legado → home';

      if (item.wpId) {
        const art = byWpId.get(Number(item.wpId));
        if (art && art.url) {
          to = art.url;
          reason = `legado wp_id=${item.wpId}`;
        } else {
          reason = `legado wp_id=${item.wpId} sem equivalente`;
        }
      } else if (item.categoryTo) {
        to = areaToAstroUrl(item.categoryTo);
        reason = `legado categoria → ${item.categoryTo}`;
      } else if (item.to && item.to.startsWith('/docs/category/')) {
        const slug = item.to.replace('/docs/category/', '').replace(/\/$/, '');
        to = areaToAstroUrl(slug);
        reason = `legado categoria via to → ${slug}`;
      }

      addMapping(map, from, to, reason);
      stats.legacyRedirects++;
    }
  }

  // 4) Páginas especiais
  const specials = [
    ['/', `${NEW_MANUAL}/`, 'home'],
    ['/docs/intro', `${NEW_MANUAL}/`, 'intro'],
    ['/docs', `${NEW_MANUAL}/`, 'docs root'],
    ['/search', `${NEW_MANUAL}/`, 'busca'],
    ['/markdown-page', `${NEW_MANUAL}/`, 'página exemplo'],
  ];
  for (const [from, to, reason] of specials) {
    addMapping(map, from, to, reason);
    stats.special++;
  }

  // Ordenar mapa
  const entries = [...map.values()].sort((a, b) => a.from.localeCompare(b.from));
  const redirectMap = {
    generated_at: new Date().toISOString(),
    retired_on: '2027-01-02',
    source_site: 'https://manual.facitydelivery.com',
    target_site: NEW_MANUAL,
    artigos_api: ARTIGOS_API,
    stats: {
      ...stats,
      total_redirects: entries.length,
      matched_article_targets: entries.filter((e) => e.to !== `${NEW_MANUAL}/` && !e.to.includes('/area/')).length,
      area_targets: entries.filter((e) => e.to.includes('/area/')).length,
      home_fallbacks: entries.filter((e) => e.to === `${NEW_MANUAL}/`).length,
    },
    redirects: entries,
  };

  fs.writeFileSync(MAP_FILE, `${JSON.stringify(redirectMap, null, 2)}\n`, 'utf8');
  console.log(`🗺️  Mapa gravado: ${path.relative(ROOT, MAP_FILE)} (${entries.length} URLs)`);

  // Gerar site
  rimraf(BUILD_DIR);
  ensureDir(BUILD_DIR);

  for (const entry of entries) {
    writeRedirectPage(entry.from, entry.to);
  }

  // llms.txt / llms-full.txt como texto curto (não HTML)
  writeTextRedirect('llms.txt', `${NEW_MANUAL}/llms.txt`, 'llms.txt');
  writeTextRedirect('llms-full.txt', `${NEW_MANUAL}/llms-full.txt`, 'llms-full.txt');

  // 404 → home do manual novo
  fs.writeFileSync(path.join(BUILD_DIR, '404.html'), redirectHtml(`${NEW_MANUAL}/`), 'utf8');

  // robots.txt liberado, apontando sitemap do manual novo
  fs.writeFileSync(
    path.join(BUILD_DIR, 'robots.txt'),
    [
      '# Espelho aposentado — manual.facitydelivery.com (02/01/2027)',
      '# Manual oficial: https://manual.facity.com.br',
      '',
      'User-agent: *',
      'Allow: /',
      '',
      `Sitemap: ${NEW_MANUAL}/sitemap-index.xml`,
      '',
    ].join('\n'),
    'utf8'
  );

  // sitemap.xml vazio / removido funcionalmente
  fs.writeFileSync(
    path.join(BUILD_DIR, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n',
    'utf8'
  );

  // CNAME
  const cname = fs.existsSync(CNAME_FILE)
    ? fs.readFileSync(CNAME_FILE, 'utf8').trim()
    : 'manual.facitydelivery.com';
  fs.writeFileSync(path.join(BUILD_DIR, 'CNAME'), `${cname}\n`, 'utf8');

  console.log('✅ Site de redirecionamento gerado em build/');
  console.log(JSON.stringify(redirectMap.stats, null, 2));
}

main().catch((err) => {
  console.error('❌ Falha ao gerar site de redirecionamento:', err.message);
  process.exit(1);
});
