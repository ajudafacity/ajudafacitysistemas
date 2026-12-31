#!/usr/bin/env node
/**
 * Script de sincronização WordPress → Docusaurus
 * 
 * Características:
 * - Identifica artigos pelo ID do WordPress (sem duplicatas)
 * - Organiza em pastas por sistema (não por categoria WP)
 * - Remove docs que sumiram do WordPress
 * - Gera llms.txt e llms-full.txt
 * - Preserva WebPs animados (não adiciona srcset)
 * - Adiciona canonical para o WordPress
 * - Falha de forma visível (sem mascarar erros)
 */

const { GraphQLClient, gql } = require('graphql-request');
const fs = require('fs-extra');
const path = require('path');
const { convert } = require('html-to-text');
const { getAreaForPost, getAreaLabel, getAreaDescription, getAreaOrder } = require('./category-mapping');

const WP_ENDPOINT = 'https://manual.facity.com.br/graphql';
const WP_BASE_URL = 'https://manual.facity.com.br';
const DOCS_DIR = path.join(__dirname, '..', 'docs');
const STATIC_DIR = path.join(__dirname, '..', 'static');
const JSON_DIR = path.join(__dirname, '..', 'json');

const client = new GraphQLClient(WP_ENDPOINT);

// Query GraphQL completa com todos os campos necessários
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
 * Busca todos os posts do WordPress com paginação.
 */
async function fetchAllPosts() {
  const allPosts = [];
  let hasNextPage = true;
  let after = null;
  let page = 1;

  console.log('📡 Buscando posts do WordPress...');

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
  return allPosts;
}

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
 * Remove HTML e retorna texto limpo para descrição.
 */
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

/**
 * Gera descrição escapada para YAML.
 */
function getDescriptionEscaped(html) {
  const text = htmlToText(html, { skipHidden: true })
    .replace(/\s+/g, ' ')
    .trim();
  const description = text.length > 160 ? `${text.slice(0, 157)}...` : text;
  return escapeYaml(description);
}

/**
 * Escapa string para uso em YAML com aspas duplas.
 */
function escapeYaml(value) {
  return String(value || '')
    .replace(/\r?\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

/**
 * Escapa conteúdo HTML para uso em template literal JavaScript.
 * Protege contra injeção de código via crases, interpolações e barras.
 */
function escapeForTemplateLiteral(html) {
  return String(html || '')
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

/**
 * Adiciona estilo responsivo a tags HTML.
 */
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
 * Normaliza HTML do WordPress para Docusaurus.
 * - Preserva WebPs originais (não adiciona srcset nem redimensiona)
 * - Converte data-src para src (lazy-load plugins)
 * - Adiciona estilos responsivos
 * - Migra domínio antigo
 */
function normalizeContentHtml(html) {
  let normalized = String(html || '');

  // Migrar domínio antigo
  normalized = normalized.replace(/https?:\/\/blog\.facity\.com\.br/gi, WP_BASE_URL);

  // Corrigir aspas tipográficas e entidades HTML ANTES de processar
  // Isso é crítico porque o WordPress às vezes retorna atributos HTML com aspas tipográficas
  // Ex: alt="texto" width="1280" → tudo fica malformado
  normalized = normalized
    // Entidades numéricas para aspas tipográficas
    .replace(/&#8220;/g, '"')   // "
    .replace(/&#8221;/g, '"')   // "
    .replace(/&#8216;/g, "'")   // '
    .replace(/&#8217;/g, "'")   // '
    .replace(/&#8243;/g, '"')   // ″ (double prime, às vezes usado como aspas)
    .replace(/&#8242;/g, "'")   // ′ (prime)
    .replace(/&#8212;/g, '—')   // em dash
    .replace(/&#8211;/g, '–')   // en dash
    // Caracteres Unicode diretos
    .replace(/[""„‟]/g, '"')    // várias aspas duplas tipográficas
    .replace(/[''‚‛]/g, "'");   // várias aspas simples tipográficas

  // Remover iframes de embed do WordPress (links internos que não funcionam fora do WP)
  // Esses iframes são usados para preview de links internos e quebram o minificador HTML
  normalized = normalized.replace(/<figure[^>]*class="[^"]*wp-block-embed[^"]*"[^>]*>[\s\S]*?<\/figure>/gi, '');
  
  // Sanitizar atributos em tags problemáticas
  // - Escapar >> e << que podem quebrar parsing HTML
  // - Remover aspas tipográficas que sobraram dentro de atributos
  normalized = normalized.replace(/<(img|a|figure|iframe|video|source|embed)[^>]*>/gi, (tag) => {
    return tag
      .replace(/(alt|title|aria-label)="([^"]*)"/gi, (match, attr, value) => {
        const escapedValue = value
          .replace(/>>/g, '&gt;&gt;')
          .replace(/<</g, '&lt;&lt;')
          .replace(/[""]/g, "'")  // Substituir aspas duplas tipográficas por simples dentro de atributos
          .replace(/—/g, '-');     // Substituir em dash por hífen simples
        return `${attr}="${escapedValue}"`;
      });
  });

  // Converter atributos de lazy-load
  normalized = normalized
    .replace(/\sdata-srcset=/gi, ' srcset=')
    .replace(/\sdata-src=/gi, ' src=');

  // Adicionar estilos responsivos às imagens
  normalized = normalized.replace(/<img\b[^>]*>/gi, (imgTag) => {
    // Não modificar srcset existente - preservar WebPs originais
    return addResponsiveStyle(imgTag, 'max-width: 100%; height: auto;');
  });

  // Adicionar estilos responsivos aos iframes
  normalized = normalized.replace(/<iframe\b[^>]*>/gi, (iframeTag) => 
    addResponsiveStyle(iframeTag, 'width: 100%; height: auto; aspect-ratio: 16/9;')
  );

  return normalized;
}

/**
 * Extrai texto limpo para busca e IA.
 */
function extractTextContent(html) {
  return htmlToText(html)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Gera conteúdo MDX para um post.
 */
function generateMdxContent(post, system) {
  const normalizedContent = normalizeContentHtml(post.content);
  const escapedContent = escapeForTemplateLiteral(normalizedContent);
  const description = getDescriptionEscaped(post.content);
  const wpUrl = post.link || `${WP_BASE_URL}${post.uri}`;
  const systemLabel = getAreaLabel(system);
  
  // Gerar slug único baseado no ID do WordPress
  const docSlug = `wp-${post.databaseId}`;

  return `---
title: "${escapeYaml(post.title)}"
description: "${description}"
slug: ${docSlug}
sidebar_label: "${escapeYaml(post.title)}"
sidebar_position: ${post.databaseId}
keywords:
  - ${system}
  - facity
  - ${post.categories?.nodes?.map(c => c.name.toLowerCase()).join('\n  - ') || 'tutorial'}
custom_edit_url: null
---

import Head from '@docusaurus/Head';

<Head>
  <link rel="canonical" href="${wpUrl}" />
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

/**
 * Gera conteúdo JSON para busca e IA.
 */
function generateJsonContent(post, system) {
  return {
    id: post.databaseId,
    title: post.title,
    slug: post.slug,
    system: system,
    systemLabel: getAreaLabel(system),
    wpUrl: post.link || `${WP_BASE_URL}${post.uri}`,
    docUrl: `/docs/${system}/wp-${post.databaseId}`,
    categories: post.categories?.nodes?.map(c => c.name) || [],
    tags: post.tags?.nodes?.map(t => t.name) || [],
    datePublished: post.dateGmt,
    dateModified: post.modifiedGmt,
    content: extractTextContent(post.content),
    description: htmlToText(post.content).slice(0, 300),
  };
}

/**
 * Gera arquivo _category_.json para uma pasta de sistema.
 */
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

/**
 * Gera llms.txt (índice) e llms-full.txt (conteúdo completo).
 */
function generateLlmsFiles(posts, postsBySystem) {
  const systemOrder = getAreaOrder();
  
  // llms.txt - índice organizado por sistema
  let llmsIndex = `# Manual Facity Sistemas
> Base de conhecimento completa para IA de suporte

## Sobre
Este arquivo contém o índice do manual da Facity, sistema para restaurantes.
Para o conteúdo completo, acesse /llms-full.txt

## Estrutura

`;

  // llms-full.txt - conteúdo completo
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
      const wpUrl = post.link || `${WP_BASE_URL}${post.uri}`;
      llmsIndex += `- [${post.title}](${wpUrl}) (ID: ${post.databaseId})\n`;
      
      llmsFull += `## ${post.title}\n`;
      llmsFull += `- ID WordPress: ${post.databaseId}\n`;
      llmsFull += `- Área: ${label}\n`;
      llmsFull += `- URL original: ${wpUrl}\n`;
      llmsFull += `- Atualizado: ${post.modifiedGmt || post.dateGmt}\n\n`;
      
      const textContent = extractTextContent(post.content);
      llmsFull += textContent + '\n\n---\n\n';
    }

    llmsIndex += '\n';
  }

  return { llmsIndex, llmsFull };
}

/**
 * Remove docs que não existem mais no WordPress.
 */
function cleanupRemovedDocs(currentWpIds) {
  const wpIdSet = new Set(currentWpIds.map(id => `wp-${id}`));
  let removed = 0;

  // Percorrer todas as pastas de sistema
  const systemOrder = getAreaOrder();
  for (const system of systemOrder) {
    const systemDir = path.join(DOCS_DIR, system);
    if (!fs.existsSync(systemDir)) continue;

    const files = fs.readdirSync(systemDir);
    for (const file of files) {
      if (!file.endsWith('.mdx')) continue;
      
      // Extrair ID do nome do arquivo (formato: wp-{id}.mdx)
      const match = file.match(/^wp-(\d+)\.mdx$/);
      if (match) {
        const docId = `wp-${match[1]}`;
        if (!wpIdSet.has(docId)) {
          const filePath = path.join(systemDir, file);
          fs.removeSync(filePath);
          console.log(`   🗑️  Removido (não existe mais no WP): ${file}`);
          removed++;
        }
      }
    }
  }

  return removed;
}

/**
 * Limpa docs antigos que usavam o formato de nome por título.
 */
function cleanupLegacyDocs() {
  let removed = 0;
  
  // Pastas antigas (cadastros, configuracoes, etc)
  const legacyDirs = ['cadastros', 'configuracoes', 'relatorios', 'impressoras', 'instalacao', 'integracoes'];
  
  for (const dir of legacyDirs) {
    const dirPath = path.join(DOCS_DIR, dir);
    if (fs.existsSync(dirPath)) {
      const files = fs.readdirSync(dirPath);
      // Manter apenas _category_.json se existir, mas remover os .mdx antigos
      for (const file of files) {
        if (file.endsWith('.mdx') && !file.startsWith('wp-')) {
          // Este é um arquivo no formato antigo (nome por título)
          fs.removeSync(path.join(dirPath, file));
          removed++;
        }
      }
      
      // Se a pasta ficou vazia (sem .mdx), remover
      const remaining = fs.readdirSync(dirPath).filter(f => f.endsWith('.mdx'));
      if (remaining.length === 0) {
        fs.removeSync(dirPath);
        console.log(`   🗑️  Pasta legada removida: ${dir}/`);
      }
    }
  }

  // Limpar pasta json antiga também
  if (fs.existsSync(JSON_DIR)) {
    for (const dir of legacyDirs) {
      const jsonDirPath = path.join(JSON_DIR, dir);
      if (fs.existsSync(jsonDirPath)) {
        fs.removeSync(jsonDirPath);
      }
    }
  }

  return removed;
}

/**
 * Remove cópias de artigos que ficaram em outra pasta (mudança de área)
 * e pastas de áreas/sistemas antigos que não fazem mais parte da estrutura.
 * Sem isso, um artigo movido de área ficaria duplicado e o caminho antigo continuaria existindo.
 */
function cleanupMisplacedDocs(postsBySystem) {
  const areaOrder = getAreaOrder();
  const expectedDir = new Map();
  for (const area of Object.keys(postsBySystem)) {
    for (const post of postsBySystem[area] || []) {
      expectedDir.set(`wp-${post.databaseId}.mdx`, area);
    }
  }
  let removed = 0;
  for (const dir of fs.readdirSync(DOCS_DIR)) {
    const dirPath = path.join(DOCS_DIR, dir);
    if (!fs.statSync(dirPath).isDirectory()) continue;
    for (const file of fs.readdirSync(dirPath)) {
      if (!/^wp-\d+\.mdx$/.test(file)) continue;
      if (expectedDir.get(file) !== dir) {
        fs.removeSync(path.join(dirPath, file));
        removed++;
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
        const m = file.match(/^wp-(\d+)\.json$/);
        if (m && expectedDir.get(`wp-${m[1]}.mdx`) !== dir) fs.removeSync(path.join(dirPath, file));
      }
      if (!areaOrder.includes(dir) && fs.readdirSync(dirPath).length === 0) fs.removeSync(dirPath);
    }
  }
  return removed;
}


/**
 * Função principal de sincronização.
 */
async function syncWordPress() {
  const startTime = Date.now();
  console.log('🚀 Iniciando sincronização WordPress → Docusaurus\n');
  console.log(`   WordPress: ${WP_BASE_URL}`);
  console.log(`   Destino: ${DOCS_DIR}\n`);

  try {
    // 1. Buscar todos os posts
    const posts = await fetchAllPosts();
    
    if (posts.length === 0) {
      throw new Error('Nenhum post retornado pela API - verificar conexão');
    }

    // 2. Organizar posts por sistema
    const postsBySystem = {};
    const allJsonDocs = [];
    const systemOrder = getAreaOrder();

    // Inicializar arrays para cada sistema
    for (const system of systemOrder) {
      postsBySystem[system] = [];
    }

    console.log('📂 Organizando posts por sistema...');
    
    for (const post of posts) {
      const categories = post.categories?.nodes || [];
      const system = getAreaForPost(post.databaseId, categories);
      
      if (!postsBySystem[system]) {
        postsBySystem[system] = [];
      }
      postsBySystem[system].push(post);
    }

    // Log de distribuição
    for (const system of systemOrder) {
      const count = postsBySystem[system]?.length || 0;
      if (count > 0) {
        console.log(`   ${getAreaLabel(system)}: ${count} artigos`);
      }
    }
    console.log('');

    // 3. Limpar docs no formato antigo
    console.log('🧹 Limpando documentos no formato antigo...');
    const legacyRemoved = cleanupLegacyDocs();
    if (legacyRemoved > 0) {
      console.log(`   ${legacyRemoved} arquivos legados removidos\n`);
    }

    // 4. Criar estrutura de pastas e arquivos
    console.log('📝 Gerando documentos...');
    let created = 0;
    let updated = 0;

    for (let i = 0; i < systemOrder.length; i++) {
      const system = systemOrder[i];
      const systemPosts = postsBySystem[system] || [];
      
      if (systemPosts.length === 0) continue;

      // Criar pasta do sistema
      const systemDir = path.join(DOCS_DIR, system);
      fs.ensureDirSync(systemDir);

      // Criar _category_.json
      const categoryJson = generateCategoryJson(system, i + 1);
      fs.writeJsonSync(path.join(systemDir, '_category_.json'), categoryJson, { spaces: 2 });

      // Criar pasta JSON do sistema
      const jsonSystemDir = path.join(JSON_DIR, system);
      fs.ensureDirSync(jsonSystemDir);

      // Gerar docs para cada post
      for (const post of systemPosts) {
        const fileName = `wp-${post.databaseId}.mdx`;
        const filePath = path.join(systemDir, fileName);
        
        const mdxContent = generateMdxContent(post, system);
        const jsonContent = generateJsonContent(post, system);
        allJsonDocs.push(jsonContent);

        // Verificar se já existe e se mudou
        const existed = fs.existsSync(filePath);
        fs.writeFileSync(filePath, mdxContent, 'utf8');
        fs.writeJsonSync(path.join(jsonSystemDir, `wp-${post.databaseId}.json`), jsonContent, { spaces: 2 });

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

    // 5. Remover docs que não existem mais no WP
    console.log('🔍 Verificando documentos removidos do WordPress...');
    const wpIds = posts.map(p => p.databaseId);
    const removedCount = cleanupRemovedDocs(wpIds);
    console.log(`   ${removedCount} documento(s) removido(s)\n`);

    // 6. Gerar llms.txt e llms-full.txt
    console.log('📄 Gerando arquivos para IA...');
    const { llmsIndex, llmsFull } = generateLlmsFiles(posts, postsBySystem);
    
    fs.ensureDirSync(STATIC_DIR);
    fs.writeFileSync(path.join(STATIC_DIR, 'llms.txt'), llmsIndex, 'utf8');
    fs.writeFileSync(path.join(STATIC_DIR, 'llms-full.txt'), llmsFull, 'utf8');
    console.log('   ✅ llms.txt e llms-full.txt gerados\n');

    // 7. Gerar JSON unificado para busca
    console.log('📄 Gerando JSON unificado...');
    const outputDir = path.join(__dirname, '..', 'output');
    fs.ensureDirSync(outputDir);
    fs.writeJsonSync(path.join(outputDir, 'knowledge-base.json'), allJsonDocs, { spaces: 2 });
    console.log(`   ✅ ${allJsonDocs.length} documentos em knowledge-base.json\n`);

    // 8. Resumo final
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log('═══════════════════════════════════════════════');
    console.log('✅ SINCRONIZAÇÃO CONCLUÍDA');
    console.log('═══════════════════════════════════════════════');
    console.log(`   Total de posts: ${posts.length}`);
    console.log(`   Novos: ${created}`);
    console.log(`   Atualizados: ${updated}`);
    console.log(`   Removidos: ${removedCount}`);
    console.log(`   Tempo: ${elapsed}s`);
    console.log('═══════════════════════════════════════════════\n');

    return { success: true, posts: posts.length, created, updated, removed: removedCount };

  } catch (error) {
    console.error('\n❌ ERRO NA SINCRONIZAÇÃO:');
    console.error(`   ${error.message}`);
    console.error('');
    
    if (error.response) {
      console.error('   Resposta da API:', JSON.stringify(error.response, null, 2));
    }
    
    // Falhar explicitamente para o CI detectar
    process.exit(1);
  }
}

// Executar se chamado diretamente
if (require.main === module) {
  syncWordPress();
}

module.exports = { syncWordPress };
