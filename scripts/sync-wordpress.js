#!/usr/bin/env node
/**
 * Script de sincronização Manual → Docusaurus
 *
 * Fontes:
 * - astro: JSON público `${MANUAL_SOURCE_URL}/api/artigos.json`
 * - wordpress: GraphQL em https://manual.facity.com.br/graphql
 * - auto (padrão): tenta Astro; se falhar, usa WordPress
 *
 * Variáveis:
 * - SYNC_SOURCE=auto|astro|wordpress (padrão: auto)
 * - MANUAL_SOURCE_URL (padrão: https://manual.facity.com.br)
 *
 * Características:
 * - Identifica artigos pelo wp_id (ou slug quando wp_id é null)
 * - Organiza em pastas por área/sistema
 * - Remove docs que sumiram da fonte (com log claro)
 * - Gera llms.txt e llms-full.txt
 * - Preserva WebPs animados (não adiciona srcset)
 * - Mantém o bloco <div class="facity-ia-ref"> no conteúdo
 * - Falha de forma visível (sem mascarar erros)
 */

const { GraphQLClient, gql } = require('graphql-request');
const fs = require('fs-extra');
const path = require('path');
const { convert } = require('html-to-text');
const { getAreaForPost, getAreaLabel, getAreaDescription, getAreaOrder, categoryMapping } = require('./category-mapping');

const WP_ENDPOINT = 'https://manual.facity.com.br/graphql';
const WP_BASE_URL = 'https://manual.facity.com.br';
const DEFAULT_MANUAL_SOURCE_URL = process.env.MANUAL_SOURCE_URL || WP_BASE_URL;
const SYNC_SOURCE = String(process.env.SYNC_SOURCE || 'auto').toLowerCase();
const DOCS_DIR = path.join(__dirname, '..', 'docs');
const STATIC_DIR = path.join(__dirname, '..', 'static');
const JSON_DIR = path.join(__dirname, '..', 'json');

const client = new GraphQLClient(WP_ENDPOINT);

const POSTS_QUERY = gql`
  query GetAllPosts($first: Int!, $after: String) {
    posts(first: $first, after: $after, where: { orderby: { field: DATE, order: DESC } }) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        databaseId
        title
        slug
        uri
        link
        content
        dateGmt
        modifiedGmt
        categories {
          nodes {
            name
            slug
            databaseId
          }
        }
        tags {
          nodes {
            name
            databaseId
          }
        }
      }
    }
  }
`;

/**
 * Sanitiza nome de arquivo removendo caracteres especiais.
 */
function sanitizeFileName(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

/**
 * ID estável do documento no Docusaurus (nome de arquivo / slug).
 * Com wp_id: wp-{id}. Sem wp_id: slug sanitizado.
 */
function getDocId(post) {
  if (post.databaseId != null && Number.isFinite(Number(post.databaseId))) {
    return `wp-${Number(post.databaseId)}`;
  }
  return sanitizeFileName(post.slug);
}

function getDocFileBase(post) {
  return getDocId(post);
}

const BASE_SKIP_SELECTORS = [
  { selector: 'img', format: 'skip' },
  { selector: 'style', format: 'skip' },
  { selector: 'script', format: 'skip' },
  { selector: 'aside.fac-suporte', format: 'skip' },
];

// skipHidden: usado só na description, para não incluir o bloco oculto
// <div class="facity-ia-ref" hidden>. O llms-full.txt continua com esse bloco.
function htmlToText(html, { skipHidden = false } = {}) {
  const selectors = skipHidden
    ? [...BASE_SKIP_SELECTORS, { selector: '[hidden]', format: 'skip' }]
    : BASE_SKIP_SELECTORS;
  return convert(html || '', {
    wordwrap: false,
    selectors,
  });
}

function getDescriptionEscaped(html) {
  const text = htmlToText(html, { skipHidden: true })
    .replace(/\s+/g, ' ')
    .trim();
  const description = text.length > 160 ? `${text.slice(0, 157)}...` : text;
  return escapeYaml(description);
}

function escapeYaml(value) {
  return String(value || '')
    .replace(/\r?\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

function escapeForTemplateLiteral(html) {
  return String(html || '')
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

function addResponsiveStyle(tag, requiredStyle) {
  if (/style\s*=/i.test(tag)) {
    return tag.replace(/style\s*=\s*"([^"]*)"/i, (match, existing) => {
      const trimmed = existing.trim();
      if (trimmed.includes(requiredStyle)) return match;
      const sep = trimmed && !trimmed.endsWith(';') ? '; ' : '';
      return `style="${trimmed}${sep}${requiredStyle}"`;
    });
  }
  return tag.replace(/<([a-z0-9-]+)/i, `<$1 style="${requiredStyle}"`);
}

/**
 * Garante que o bloco oculto da IA esteja no HTML do artigo.
 * - Se content já contém .facity-ia-ref, não altera.
 * - Se ia_ref_html veio separado, injeta o mesmo markup usado no WordPress.
 */
function ensureIaRefInContent(contentHtml, iaRefHtml) {
  const content = String(contentHtml || '');
  if (/class=["'][^"']*\bfacity-ia-ref\b/i.test(content)) {
    return content;
  }
  if (iaRefHtml == null || String(iaRefHtml).trim() === '') {
    return content;
  }

  const inner = String(iaRefHtml).trim();
  // Aceita tanto o HTML interno quanto o bloco completo
  if (/class=["'][^"']*\bfacity-ia-ref\b/i.test(inner)) {
    return `${content}\n\n${inner}\n`;
  }

  const block = `<div class="facity-ia-ref" hidden aria-hidden="true" style="display:none">\n${inner}\n</div>`;
  return `${content}\n\n${block}\n`;
}

function normalizeContentHtml(html, baseUrl = WP_BASE_URL) {
  let normalized = String(html || '');

  normalized = normalized.replace(/https?:\/\/blog\.facity\.com\.br/gi, baseUrl);

  normalized = normalized
    .replace(/&#8220;/g, '"')
    .replace(/&#8221;/g, '"')
    .replace(/&#8216;/g, "'")
    .replace(/&#8217;/g, "'")
    .replace(/&#8243;/g, '"')
    .replace(/&#8242;/g, "'")
    .replace(/&#8212;/g, '—')
    .replace(/&#8211;/g, '–')
    .replace(/[""„‟]/g, '"')
    .replace(/[''‚‛]/g, "'");

  normalized = normalized.replace(/<figure[^>]*class="[^"]*wp-block-embed[^"]*"[^>]*>[\s\S]*?<\/figure>/gi, '');

  normalized = normalized.replace(/<(img|a|figure|iframe|video|source|embed)[^>]*>/gi, (tag) => {
    return tag
      .replace(/(alt|title|aria-label)="([^"]*)"/gi, (match, attr, value) => {
        const escapedValue = value
          .replace(/>>/g, '&gt;&gt;')
          .replace(/<</g, '&lt;&lt;')
          .replace(/[""]/g, "'")
          .replace(/—/g, '-');
        return `${attr}="${escapedValue}"`;
      });
  });

  normalized = normalized
    .replace(/\sdata-srcset=/gi, ' srcset=')
    .replace(/\sdata-src=/gi, ' src=');

  normalized = normalized.replace(/<img\b[^>]*>/gi, (imgTag) => {
    return addResponsiveStyle(imgTag, 'max-width: 100%; height: auto;');
  });

  normalized = normalized.replace(/<iframe\b[^>]*>/gi, (iframeTag) =>
    addResponsiveStyle(iframeTag, 'width: 100%; height: auto; aspect-ratio: 16/9;')
  );

  return normalized;
}

function extractTextContent(html) {
  return htmlToText(html)
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveArea(post) {
  // Preferir área explícita da fonte Astro quando não há wp_id (artigo novo)
  if (post.databaseId == null && post.astroAreaSlug) {
    const slug = String(post.astroAreaSlug).toLowerCase();
    return categoryMapping.wpAreaSlugToArea[slug] || slug;
  }
  return getAreaForPost(post.databaseId, post.categories?.nodes || []);
}

function generateMdxContent(post, system, siteBaseUrl = WP_BASE_URL) {
  const normalizedContent = normalizeContentHtml(post.content, siteBaseUrl);
  const escapedContent = escapeForTemplateLiteral(normalizedContent);
  const description = getDescriptionEscaped(post.content);
  const canonicalUrl = post.link || `${siteBaseUrl}/${post.slug}/`;
  const systemLabel = getAreaLabel(system);
  const docSlug = getDocId(post);
  const sidebarPosition = post.databaseId != null ? Number(post.databaseId) : 9000;

  return `---
title: "${escapeYaml(post.title)}"
description: "${description}"
slug: ${docSlug}
sidebar_label: "${escapeYaml(post.title)}"
sidebar_position: ${sidebarPosition}
keywords:
  - ${system}
  - facity
  - ${post.categories?.nodes?.map(c => c.name.toLowerCase()).join('\n  - ') || 'tutorial'}
custom_edit_url: null
---

import Head from '@docusaurus/Head';

<Head>
  <link rel="canonical" href="${canonicalUrl}" />
  <meta name="robots" content="noindex, follow" />
</Head>

<nav aria-label="Breadcrumb" style={{fontSize: '0.875rem', marginBottom: '1rem', color: 'var(--ifm-color-emphasis-600)'}}>
  <a href="/docs/intro">Início</a> › <a href="/docs/category/${system}">{${JSON.stringify(systemLabel)}}</a>
</nav>

<>
  <div dangerouslySetInnerHTML={{ __html: \`
    ${escapedContent}
  \` }} />
</>
`;
}

function generateJsonContent(post, system, siteBaseUrl = WP_BASE_URL) {
  const docId = getDocId(post);
  return {
    id: post.databaseId != null ? post.databaseId : docId,
    title: post.title,
    slug: post.slug,
    system: system,
    systemLabel: getAreaLabel(system),
    wpUrl: post.link || `${siteBaseUrl}/${post.slug}/`,
    docUrl: `/docs/${system}/${docId}`,
    categories: post.categories?.nodes?.map(c => c.name) || [],
    tags: post.tags?.nodes?.map(t => t.name) || [],
    datePublished: post.dateGmt,
    dateModified: post.modifiedGmt,
    content: extractTextContent(post.content),
    description: htmlToText(post.content).slice(0, 300),
  };
}

function generateCategoryJson(systemSlug, position) {
  const label = getAreaLabel(systemSlug);
  return {
    label: label,
    position: position,
    link: {
      type: 'generated-index',
      title: label,
      description: getAreaDescription(systemSlug),
      slug: `/category/${systemSlug}`,
    },
  };
}

function generateLlmsFiles(posts, postsBySystem, siteBaseUrl = WP_BASE_URL) {
  const systemOrder = getAreaOrder();

  let llmsIndex = `# Manual Facity Sistemas
> Base de conhecimento completa para IA de suporte

## Sobre
Este arquivo contém o índice do manual da Facity, sistema para restaurantes.
Para o conteúdo completo, acesse /llms-full.txt

## Estrutura

`;

  let llmsFull = `# Manual Facity Sistemas - Conteúdo Completo
> Gerado em ${new Date().toISOString()}
> Total: ${posts.length} artigos

---

`;

  for (const system of systemOrder) {
    const systemPosts = postsBySystem[system] || [];
    if (systemPosts.length === 0) continue;

    const label = getAreaLabel(system);

    llmsIndex += `### ${label}\n`;
    llmsFull += `# ${label}\n\n`;

    for (const post of systemPosts) {
      const docId = getDocId(post);
      const url = post.link || `${siteBaseUrl}/${post.slug}/`;
      const idLabel = post.databaseId != null ? post.databaseId : docId;
      llmsIndex += `- [${post.title}](${url}) (ID: ${idLabel})\n`;

      llmsFull += `## ${post.title}\n`;
      llmsFull += `- ID WordPress: ${idLabel}\n`;
      llmsFull += `- Área: ${label}\n`;
      llmsFull += `- URL original: ${url}\n`;
      llmsFull += `- Atualizado: ${post.modifiedGmt || post.dateGmt}\n\n`;

      const textContent = extractTextContent(post.content);
      llmsFull += textContent + '\n\n---\n\n';
    }

    llmsIndex += '\n';
  }

  return { llmsIndex, llmsFull };
}

/**
 * Remove docs que não existem mais na fonte atual (com log claro).
 */
function cleanupRemovedDocs(currentDocIds) {
  const idSet = new Set(currentDocIds);
  let removed = 0;

  const systemOrder = getAreaOrder();
  for (const system of systemOrder) {
    const systemDir = path.join(DOCS_DIR, system);
    if (!fs.existsSync(systemDir)) continue;

    const files = fs.readdirSync(systemDir);
    for (const file of files) {
      if (!file.endsWith('.mdx')) continue;

      const base = file.replace(/\.mdx$/, '');
      // Só remove arquivos gerados pelo sync (wp-* ou slug sem intro)
      if (base === 'intro') continue;

      if (!idSet.has(base)) {
        const filePath = path.join(systemDir, file);
        fs.removeSync(filePath);
        console.log(`   🗑️  Removido (não existe mais na fonte): ${system}/${file}`);
        removed++;
      }
    }
  }

  return removed;
}

function cleanupLegacyDocs() {
  let removed = 0;
  const currentAreas = new Set(getAreaOrder());

  // Pastas do formato antigo que NÃO fazem parte das áreas atuais
  const legacyDirs = ['cadastros', 'impressoras', 'instalacao', 'integracoes'];

  for (const dir of legacyDirs) {
    if (currentAreas.has(dir)) continue;
    const dirPath = path.join(DOCS_DIR, dir);
    if (fs.existsSync(dirPath)) {
      const files = fs.readdirSync(dirPath);
      for (const file of files) {
        if (file.endsWith('.mdx') && !file.startsWith('wp-')) {
          fs.removeSync(path.join(dirPath, file));
          removed++;
        }
      }

      const remaining = fs.readdirSync(dirPath).filter(f => f.endsWith('.mdx'));
      if (remaining.length === 0) {
        fs.removeSync(dirPath);
        console.log(`   🗑️  Pasta legada removida: ${dir}/`);
      }
    }
  }

  if (fs.existsSync(JSON_DIR)) {
    for (const dir of legacyDirs) {
      if (currentAreas.has(dir)) continue;
      const jsonDirPath = path.join(JSON_DIR, dir);
      if (fs.existsSync(jsonDirPath)) {
        fs.removeSync(jsonDirPath);
      }
    }
  }

  return removed;
}

function cleanupMisplacedDocs(postsBySystem) {
  const areaOrder = getAreaOrder();
  const expectedDir = new Map();
  for (const area of Object.keys(postsBySystem)) {
    for (const post of postsBySystem[area] || []) {
      expectedDir.set(`${getDocFileBase(post)}.mdx`, area);
    }
  }
  let removed = 0;
  for (const dir of fs.readdirSync(DOCS_DIR)) {
    const dirPath = path.join(DOCS_DIR, dir);
    if (!fs.statSync(dirPath).isDirectory()) continue;
    for (const file of fs.readdirSync(dirPath)) {
      if (!file.endsWith('.mdx') || file === 'intro.mdx') continue;
      // Arquivos gerados pelo sync: wp-*.mdx ou qualquer .mdx sincronizado
      if (!expectedDir.has(file) && !file.startsWith('wp-') && !/^[a-z0-9-]+\.mdx$/.test(file)) {
        continue;
      }
      if (expectedDir.get(file) !== dir) {
        // Só remove se for um doc do sync (está no mapa com outra pasta, ou wp-*)
        if (expectedDir.has(file) || file.startsWith('wp-')) {
          fs.removeSync(path.join(dirPath, file));
          removed++;
        }
      }
    }
    if (!areaOrder.includes(dir)) {
      const left = fs.readdirSync(dirPath);
      if (left.every(f => f === '_category_.json')) {
        fs.removeSync(dirPath);
        console.log(`   🗑️  Pasta antiga removida: docs/${dir}/`);
      }
    }
  }
  if (fs.existsSync(JSON_DIR)) {
    for (const dir of fs.readdirSync(JSON_DIR)) {
      const dirPath = path.join(JSON_DIR, dir);
      if (!fs.statSync(dirPath).isDirectory()) continue;
      for (const file of fs.readdirSync(dirPath)) {
        const base = file.replace(/\.json$/, '');
        if (expectedDir.get(`${base}.mdx`) !== dir) {
          fs.removeSync(path.join(dirPath, file));
        }
      }
      if (!areaOrder.includes(dir) && fs.readdirSync(dirPath).length === 0) fs.removeSync(dirPath);
    }
  }
  return removed;
}

/**
 * Busca todos os posts do WordPress com paginação.
 */
async function fetchWordPressPosts() {
  const allPosts = [];
  let hasNextPage = true;
  let after = null;
  let page = 1;

  console.log('📡 Buscando posts do WordPress (GraphQL)...');

  while (hasNextPage) {
    console.log(`   Página ${page}...`);

    const data = await client.request(POSTS_QUERY, { first: 100, after });

    if (!data?.posts?.nodes) {
      throw new Error('Resposta inválida da API GraphQL');
    }

    allPosts.push(...data.posts.nodes);
    hasNextPage = data.posts.pageInfo.hasNextPage;
    after = data.posts.pageInfo.endCursor;
    page++;
  }

  console.log(`✅ ${allPosts.length} posts encontrados no WordPress\n`);
  return allPosts.map(normalizeWordPressPost);
}

function normalizeWordPressPost(node) {
  return {
    databaseId: node.databaseId,
    title: node.title,
    slug: node.slug,
    link: node.link || `${WP_BASE_URL}${node.uri || ''}`,
    content: node.content || '',
    dateGmt: node.dateGmt,
    modifiedGmt: node.modifiedGmt,
    categories: node.categories || { nodes: [] },
    tags: node.tags || { nodes: [] },
    astroAreaSlug: null,
  };
}

function isValidAstroPayload(data) {
  return Boolean(
    data
    && typeof data === 'object'
    && Number(data.version) === 1
    && Array.isArray(data.artigos)
  );
}

async function fetchAstroPayload(baseUrl) {
  const root = String(baseUrl || DEFAULT_MANUAL_SOURCE_URL).replace(/\/$/, '');
  const url = `${root}/api/artigos.json`;
  console.log(`📡 Buscando artigos Astro em ${url}...`);

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });

  if (response.status !== 200) {
    throw new Error(`Astro API retornou HTTP ${response.status} em ${url}`);
  }

  const data = await response.json();
  if (!isValidAstroPayload(data)) {
    throw new Error(`JSON inválido em ${url}: esperado { version:1, artigos:[] }`);
  }

  return { data, baseUrl: root };
}

function normalizeAstroArticle(article, siteBaseUrl) {
  const wpId = article.wp_id == null || article.wp_id === ''
    ? null
    : Number(article.wp_id);

  if (wpId != null && !Number.isFinite(wpId)) {
    throw new Error(`Artigo ${article.slug}: wp_id inválido (${article.wp_id})`);
  }

  const content = ensureIaRefInContent(article.content_html, article.ia_ref_html);
  const categories = {
    nodes: (article.categories || []).map((c, index) => ({
      name: c.name || c.slug || `categoria-${index}`,
      slug: c.slug || sanitizeFileName(c.name || `categoria-${index}`),
      databaseId: null,
    })),
  };

  // Incluir a área Astro como categoria só quando ainda não houver categoria-área
  // equivalente (ex.: WP usa slug "impressora" para a área "impressao").
  if (article.area?.slug) {
    const areaSlug = String(article.area.slug);
    const alreadyHasArea = categories.nodes.some((c) => {
      const mapped = categoryMapping.wpAreaSlugToArea[c.slug] || c.slug;
      return mapped === areaSlug || c.slug === areaSlug;
    });
    if (!alreadyHasArea) {
      categories.nodes.unshift({
        name: article.area.name || areaSlug,
        slug: areaSlug,
        databaseId: null,
      });
    }
  }

  return {
    databaseId: wpId,
    title: article.title,
    slug: article.slug,
    link: article.url || `${siteBaseUrl}/${article.slug}/`,
    content,
    dateGmt: article.date || null,
    modifiedGmt: article.modified || article.date || null,
    categories,
    tags: { nodes: [] },
    astroAreaSlug: article.area?.slug || null,
  };
}

async function fetchAstroPosts(baseUrl = DEFAULT_MANUAL_SOURCE_URL) {
  const { data, baseUrl: root } = await fetchAstroPayload(baseUrl);
  const posts = data.artigos.map((article) => normalizeAstroArticle(article, data.site || root));
  console.log(`✅ ${posts.length} artigos encontrados na fonte Astro (gerado em ${data.generated_at || 'n/d'})\n`);
  return { posts, siteBaseUrl: data.site || root };
}

/**
 * Resolve a fonte efetiva conforme SYNC_SOURCE.
 */
async function resolveSource() {
  const mode = SYNC_SOURCE;
  if (!['auto', 'astro', 'wordpress'].includes(mode)) {
    throw new Error(`SYNC_SOURCE inválido: ${mode}. Use auto|astro|wordpress`);
  }

  if (mode === 'wordpress') {
    const posts = await fetchWordPressPosts();
    return { source: 'wordpress', posts, siteBaseUrl: WP_BASE_URL };
  }

  if (mode === 'astro') {
    const { posts, siteBaseUrl } = await fetchAstroPosts(DEFAULT_MANUAL_SOURCE_URL);
    return { source: 'astro', posts, siteBaseUrl };
  }

  // auto: tenta Astro; se não estiver disponível/válido, cai no WordPress
  try {
    const { posts, siteBaseUrl } = await fetchAstroPosts(DEFAULT_MANUAL_SOURCE_URL);
    return { source: 'astro', posts, siteBaseUrl };
  } catch (error) {
    console.log(`ℹ️  Fonte Astro indisponível (${error.message})`);
    console.log('   Caindo para WordPress GraphQL...\n');
    const posts = await fetchWordPressPosts();
    return { source: 'wordpress', posts, siteBaseUrl: WP_BASE_URL };
  }
}

/**
 * Função principal de sincronização.
 */
async function syncWordPress() {
  const startTime = Date.now();
  console.log('🚀 Iniciando sincronização Manual → Docusaurus\n');
  console.log(`   SYNC_SOURCE: ${SYNC_SOURCE}`);
  console.log(`   MANUAL_SOURCE_URL: ${DEFAULT_MANUAL_SOURCE_URL}`);
  console.log(`   Destino: ${DOCS_DIR}\n`);

  try {
    const { source, posts, siteBaseUrl } = await resolveSource();
    console.log(`📌 Fonte efetiva: ${source}\n`);

    if (posts.length === 0) {
      throw new Error('Nenhum post retornado pela fonte - verificar conexão');
    }

    const postsBySystem = {};
    const allJsonDocs = [];
    const systemOrder = getAreaOrder();

    for (const system of systemOrder) {
      postsBySystem[system] = [];
    }

    console.log('📂 Organizando posts por área...');

    for (const post of posts) {
      const system = resolveArea(post);

      if (!postsBySystem[system]) {
        postsBySystem[system] = [];
      }
      postsBySystem[system].push(post);
    }

    for (const system of systemOrder) {
      const count = postsBySystem[system]?.length || 0;
      if (count > 0) {
        console.log(`   ${getAreaLabel(system)}: ${count} artigos`);
      }
    }
    console.log('');

    console.log('🧹 Limpando documentos no formato antigo...');
    const legacyRemoved = cleanupLegacyDocs();
    if (legacyRemoved > 0) {
      console.log(`   ${legacyRemoved} arquivos legados removidos\n`);
    }

    console.log('📝 Gerando documentos...');
    let created = 0;
    let updated = 0;

    for (let i = 0; i < systemOrder.length; i++) {
      const system = systemOrder[i];
      const systemPosts = postsBySystem[system] || [];

      if (systemPosts.length === 0) continue;

      const systemDir = path.join(DOCS_DIR, system);
      fs.ensureDirSync(systemDir);

      const categoryJson = generateCategoryJson(system, i + 1);
      fs.writeJsonSync(path.join(systemDir, '_category_.json'), categoryJson, { spaces: 2 });

      const jsonSystemDir = path.join(JSON_DIR, system);
      fs.ensureDirSync(jsonSystemDir);

      for (const post of systemPosts) {
        const fileBase = getDocFileBase(post);
        const fileName = `${fileBase}.mdx`;
        const filePath = path.join(systemDir, fileName);

        const mdxContent = generateMdxContent(post, system, siteBaseUrl);
        const jsonContent = generateJsonContent(post, system, siteBaseUrl);
        allJsonDocs.push(jsonContent);

        const existed = fs.existsSync(filePath);
        fs.writeFileSync(filePath, mdxContent, 'utf8');
        fs.writeJsonSync(path.join(jsonSystemDir, `${fileBase}.json`), jsonContent, { spaces: 2 });

        if (existed) {
          updated++;
        } else {
          created++;
        }
      }
    }

    console.log(`   ✅ ${created} novos, ${updated} atualizados\n`);

    const misplaced = cleanupMisplacedDocs(postsBySystem);
    if (misplaced > 0) {
      console.log(`   🗑️  ${misplaced} cópia(s) em pasta antiga removida(s)\n`);
    }

    console.log('🔍 Verificando documentos removidos da fonte...');
    const docIds = posts.map(getDocId);
    const removedCount = cleanupRemovedDocs(docIds);
    console.log(`   ${removedCount} documento(s) removido(s)\n`);

    console.log('📄 Gerando arquivos para IA...');
    const { llmsIndex, llmsFull } = generateLlmsFiles(posts, postsBySystem, siteBaseUrl);

    fs.ensureDirSync(STATIC_DIR);
    fs.writeFileSync(path.join(STATIC_DIR, 'llms.txt'), llmsIndex, 'utf8');
    fs.writeFileSync(path.join(STATIC_DIR, 'llms-full.txt'), llmsFull, 'utf8');
    console.log('   ✅ llms.txt e llms-full.txt gerados\n');

    console.log('📄 Gerando JSON unificado...');
    const outputDir = path.join(__dirname, '..', 'output');
    fs.ensureDirSync(outputDir);
    fs.writeJsonSync(path.join(outputDir, 'knowledge-base.json'), allJsonDocs, { spaces: 2 });
    console.log(`   ✅ ${allJsonDocs.length} documentos em knowledge-base.json\n`);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log('═══════════════════════════════════════════════');
    console.log('✅ SINCRONIZAÇÃO CONCLUÍDA');
    console.log('═══════════════════════════════════════════════');
    console.log(`   Fonte: ${source}`);
    console.log(`   Total de posts: ${posts.length}`);
    console.log(`   Novos: ${created}`);
    console.log(`   Atualizados: ${updated}`);
    console.log(`   Removidos: ${removedCount}`);
    console.log(`   Tempo: ${elapsed}s`);
    console.log('═══════════════════════════════════════════════\n');

    return { success: true, source, posts: posts.length, created, updated, removed: removedCount };

  } catch (error) {
    console.error('\n❌ ERRO NA SINCRONIZAÇÃO:');
    console.error(`   ${error.message}`);
    console.error('');

    if (error.response) {
      console.error('   Resposta da API:', JSON.stringify(error.response, null, 2));
    }

    process.exit(1);
  }
}

if (require.main === module) {
  syncWordPress();
}

module.exports = {
  syncWordPress,
  resolveSource,
  fetchAstroPosts,
  fetchWordPressPosts,
  ensureIaRefInContent,
  isValidAstroPayload,
  getDocId,
  normalizeAstroArticle,
};
