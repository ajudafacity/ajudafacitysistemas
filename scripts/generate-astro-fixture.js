#!/usr/bin/env node
/**
 * Gera um JSON de exemplo no contrato /api/artigos.json
 * a partir da API GraphQL atual do WordPress.
 *
 * Uso:
 *   node scripts/generate-astro-fixture.js
 *   node scripts/generate-astro-fixture.js --out scripts/fixtures/artigos.json
 */

const fs = require('fs-extra');
const path = require('path');
const { GraphQLClient, gql } = require('graphql-request');
const { getAreaForPost, getAreaLabel } = require('./category-mapping');

const WP_ENDPOINT = 'https://manual.facity.com.br/graphql';
const WP_BASE_URL = 'https://manual.facity.com.br';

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
        excerpt
        dateGmt
        modifiedGmt
        author {
          node {
            name
          }
        }
        categories {
          nodes {
            name
            slug
          }
        }
        featuredImage {
          node {
            sourceUrl
          }
        }
      }
    }
  }
`;

function extractIaRef(html) {
  const content = String(html || '');
  const match = content.match(
    /<div([^>]*\bclass=["'][^"']*\bfacity-ia-ref\b[^"']*["'][^>]*)>([\s\S]*?)<\/div>/i
  );
  if (!match) {
    return { content_html: content, ia_ref_html: null };
  }

  // Mantém content_html igual ao WP (com o bloco) para o fixture de comparação.
  // O sync detecta .facity-ia-ref e não duplica; ia_ref_html fica disponível
  // como no contrato Astro (conteúdo interno do bloco oculto).
  return { content_html: content, ia_ref_html: match[2].trim() };
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchAllPosts() {
  const client = new GraphQLClient(WP_ENDPOINT);
  const allPosts = [];
  let hasNextPage = true;
  let after = null;

  while (hasNextPage) {
    const data = await client.request(POSTS_QUERY, { first: 100, after });
    allPosts.push(...data.posts.nodes);
    hasNextPage = data.posts.pageInfo.hasNextPage;
    after = data.posts.pageInfo.endCursor;
  }

  return allPosts;
}

async function main() {
  const outArgIndex = process.argv.indexOf('--out');
  const outPath = outArgIndex >= 0
    ? path.resolve(process.argv[outArgIndex + 1])
    : path.join(__dirname, 'fixtures', 'artigos.json');

  console.log('📡 Gerando fixture Astro a partir do WordPress...');
  const posts = await fetchAllPosts();

  const artigos = posts.map((post) => {
    const categories = post.categories?.nodes || [];
    const areaSlug = getAreaForPost(post.databaseId, categories);
    const { content_html, ia_ref_html } = extractIaRef(post.content);

    return {
      wp_id: post.databaseId,
      slug: post.slug,
      url: post.link || `${WP_BASE_URL}${post.uri || ''}`,
      title: post.title,
      excerpt: stripHtml(post.excerpt) || null,
      date: post.dateGmt,
      modified: post.modifiedGmt,
      author: post.author?.node?.name || null,
      area: {
        slug: areaSlug,
        name: getAreaLabel(areaSlug),
      },
      categories: categories.map((c) => ({ slug: c.slug, name: c.name })),
      cover: post.featuredImage?.node?.sourceUrl || null,
      content_html,
      ia_ref_html,
      content_text: stripHtml(content_html),
    };
  });

  const payload = {
    version: 1,
    generated_at: new Date().toISOString(),
    site: WP_BASE_URL,
    count: artigos.length,
    artigos,
  };

  await fs.ensureDir(path.dirname(outPath));
  await fs.writeJson(outPath, payload, { spaces: 2 });
  console.log(`✅ Fixture gerado: ${outPath}`);
  console.log(`   ${artigos.length} artigos (${artigos.filter((a) => a.ia_ref_html).length} com ia_ref_html)`);
}

main().catch((error) => {
  console.error('❌ Falha ao gerar fixture:', error.message);
  process.exit(1);
});
