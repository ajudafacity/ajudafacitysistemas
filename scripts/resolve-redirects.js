/**
 * Resolve redirecionamentos dinamicamente baseado no estado atual de docs/
 * 
 * Este módulo é importado pelo docusaurus.config.js durante o build.
 * Ele lê o mapeamento histórico (redirects-meta.json) e resolve cada destino
 * para a localização ATUAL do artigo, sem modificar arquivos versionados.
 * 
 * - Se o artigo mudou de seção: aponta para a nova localização
 * - Se o artigo foi removido: aponta para /docs/intro (fallback)
 * - Se não tem wpId: mantém o destino original (ou fallback se não existir)
 */

const fs = require('fs');
const path = require('path');

const DOCS_DIR = path.join(__dirname, '..', 'docs');
const REDIRECTS_META_FILE = path.join(__dirname, '..', 'redirects-meta.json');
const FALLBACK_URL = '/docs/intro';

/**
 * Encontra a localização atual de um artigo pelo ID do WordPress
 */
function findCurrentPathForWpId(wpId) {
  if (!wpId) return null;
  
  let systems;
  try {
    systems = fs.readdirSync(DOCS_DIR).filter(d => {
      const dirPath = path.join(DOCS_DIR, d);
      return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
    });
  } catch {
    return null;
  }
  
  for (const system of systems) {
    const fileName = `wp-${wpId}.mdx`;
    const filePath = path.join(DOCS_DIR, system, fileName);
    if (fs.existsSync(filePath)) {
      return `/docs/${system}/wp-${wpId}`;
    }
  }
  return null;
}

/**
 * Verifica se um destino existe em docs/
 */
function destinationExists(toUrl) {
  if (!toUrl || !toUrl.startsWith('/docs/')) return false;
  
  // Extrair caminho relativo
  const relativePath = toUrl.replace(/^\/docs\//, '');
  
  // Verificar se é uma categoria
  if (relativePath.startsWith('category/')) {
    // Categorias são geradas automaticamente se a pasta existe
    const categorySlug = relativePath.replace('category/', '');
    const categoryDir = path.join(DOCS_DIR, categorySlug);
    return fs.existsSync(categoryDir);
  }
  
  // Verificar se é um arquivo .mdx
  const mdxPath = path.join(DOCS_DIR, relativePath + '.mdx');
  if (fs.existsSync(mdxPath)) return true;
  
  // Verificar se é um arquivo .md
  const mdPath = path.join(DOCS_DIR, relativePath + '.md');
  if (fs.existsSync(mdPath)) return true;
  
  // Verificar intro especial
  if (relativePath === 'intro') {
    return fs.existsSync(path.join(DOCS_DIR, 'intro.md')) || 
           fs.existsSync(path.join(DOCS_DIR, 'intro.mdx'));
  }
  
  return false;
}

/**
 * Resolve todos os redirecionamentos para o estado atual de docs/
 * Retorna array no formato esperado pelo plugin (apenas from/to)
 */
function resolveRedirects() {
  // Carregar metadados
  if (!fs.existsSync(REDIRECTS_META_FILE)) {
    console.warn('[redirects] Arquivo redirects-meta.json não encontrado');
    return [];
  }
  
  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(REDIRECTS_META_FILE, 'utf8'));
  } catch (err) {
    console.error('[redirects] Erro ao ler redirects-meta.json:', err.message);
    return [];
  }
  
  const resolved = [];
  let updated = 0;
  let fallbacks = 0;
  
  for (const item of meta) {
    let resolvedTo = item.to;
    
    if (item.wpId) {
      // Buscar localização atual pelo wpId
      const currentPath = findCurrentPathForWpId(item.wpId);
      
      if (currentPath) {
        // Artigo existe - usar localização atual
        if (currentPath !== item.to) {
          updated++;
        }
        resolvedTo = currentPath;
      } else {
        // Artigo foi removido - usar fallback
        resolvedTo = FALLBACK_URL;
        fallbacks++;
      }
    } else {
      // Sem wpId - verificar se destino original existe
      if (!destinationExists(item.to)) {
        resolvedTo = FALLBACK_URL;
        fallbacks++;
      }
    }
    
    resolved.push({
      from: item.from,
      to: resolvedTo,
    });
  }
  
  // Log apenas se houver mudanças
  if (updated > 0 || fallbacks > 0) {
    console.log(`[redirects] Resolvidos: ${updated} mudaram de seção, ${fallbacks} usam fallback`);
  }
  
  return resolved;
}

module.exports = { resolveRedirects, findCurrentPathForWpId, destinationExists, FALLBACK_URL };
