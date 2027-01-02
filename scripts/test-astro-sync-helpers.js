#!/usr/bin/env node
/**
 * Testes rápidos dos helpers da fonte Astro (sem rede).
 */
const assert = require('assert');
const {
  ensureIaRefInContent,
  isValidAstroPayload,
  getDocId,
  normalizeAstroArticle,
} = require('./sync-wordpress');

function testEnsureIaRef() {
  const withBlock = '<p>visivel</p><div class="facity-ia-ref" hidden>ref</div>';
  assert.strictEqual(ensureIaRefInContent(withBlock, 'outra'), withBlock);

  const injected = ensureIaRefInContent('<p>visivel</p>', '<p>ref tecnica</p>');
  assert.match(injected, /facity-ia-ref/);
  assert.match(injected, /ref tecnica/);
  assert.match(injected, /hidden aria-hidden="true"/);

  const alreadyFull = ensureIaRefInContent('<p>x</p>', '<div class="facity-ia-ref" hidden>y</div>');
  assert.match(alreadyFull, /<div class="facity-ia-ref" hidden>y<\/div>/);
}

function testPayloadValidation() {
  assert.strictEqual(isValidAstroPayload({ version: 1, artigos: [] }), true);
  assert.strictEqual(isValidAstroPayload({ version: 2, artigos: [] }), false);
  assert.strictEqual(isValidAstroPayload({ version: 1 }), false);
  assert.strictEqual(isValidAstroPayload(null), false);
}

function testDocIds() {
  assert.strictEqual(getDocId({ databaseId: 2106, slug: 'caixa' }), 'wp-2106');
  assert.strictEqual(getDocId({ databaseId: null, slug: 'novo-artigo' }), 'novo-artigo');
  assert.strictEqual(getDocId({ databaseId: null, slug: 'Novo Artigo!' }), 'novo-artigo');
}

function testNormalizeAstro() {
  const post = normalizeAstroArticle({
    wp_id: 2106,
    slug: 'como-controlar-o-caixa',
    url: 'https://manual.facity.com.br/como-controlar-o-caixa/',
    title: 'Caixa',
    date: '2024-01-01T00:00:00',
    modified: '2024-01-02T00:00:00',
    area: { slug: 'operacao-diaria', name: 'Operação diária' },
    categories: [{ slug: 'operacao-diaria', name: 'Operação diária' }],
    content_html: '<p>passo a passo</p>',
    ia_ref_html: '<p>rota /openingcashier</p>',
    content_text: 'passo a passo',
  }, 'https://manual.facity.com.br');

  assert.strictEqual(post.databaseId, 2106);
  assert.match(post.content, /facity-ia-ref/);
  assert.match(post.content, /openingcashier/);
  assert.strictEqual(getDocId(post), 'wp-2106');

  const novo = normalizeAstroArticle({
    wp_id: null,
    slug: 'artigo-novo-astro',
    title: 'Novo',
    area: { slug: 'comece-por-aqui', name: 'Comece por aqui' },
    categories: [],
    content_html: '<p>oi</p>',
    ia_ref_html: null,
  }, 'https://manual.facity.com.br');
  assert.strictEqual(novo.databaseId, null);
  assert.strictEqual(getDocId(novo), 'artigo-novo-astro');
}

testEnsureIaRef();
testPayloadValidation();
testDocIds();
testNormalizeAstro();
console.log('✅ test-astro-sync-helpers: ok');
