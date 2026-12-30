#!/usr/bin/env node
/**
 * Script para gerar redirecionamentos de URLs antigas para novas
 * 
 * Este script:
 * 1. Analisa os arquivos antigos no commit base
 * 2. Mapeia para os novos destinos baseado no ID do WordPress
 * 3. Gera configuração para o plugin de redirecionamento do Docusaurus
 * 4. Cria também páginas de categoria antigas redirecionando para novas
 */

const fs = require('fs-extra');
const path = require('path');
const { execSync } = require('child_process');

const BASE_COMMIT = '1d041463aac52010fcef1f5ddd5bbeea8bf3b00c';
const DOCS_DIR = path.join(__dirname, '..', 'docs');

// Mapeamento manual de títulos para IDs WordPress
// Baseado na análise dos arquivos deletados e renomeados
const TITLE_TO_WP_ID = {
  'Como autorizar a integração com ifood?': 1910,
  'Como configurar senhas de retirada?': 1469,
  'Como criar chave do Google Maps e configurar taxa de entrega (Km)?': 368,
  'Como criar opcionais e colocar na seção?': 258, // Similar ao "colocar no produto"
  'Como integrar o Mercado Pago no Sistema Facity?': 1593,
  'Guia Passo a Passo: Como aproveitar ao máximo os Sistemas Facity Controle': 1880,
  'Mapa de URLS para Facebook Pixel': 1097,
  'Como alterar tempo estimado?': 1491,
  'Como baixar e instalar o sistema Facity?': 1526,
  'Como configurar formas de pagamento?': 841,
  'Como configurar taxas de entrega (bairro)?': 302,
  'Como configurar tempo estimado?': 850,
  'Como resolver problemas no WhatsApp de sincronismo entre mensagem do celular e navegador?': 1069,
  'Como configurar o Facity Impressor?': 1619,
  'Como baixar e instalar app dos garçons da versão online?': 1052,
  'Como baixar e instalar o Anydesk?': 448,
};

// Mapeamento de categorias antigas para novas
const CATEGORY_REDIRECTS = {
  '/docs/category/cadastros': '/docs/category/painel-administrativo',
  '/docs/category/configuracoes': '/docs/category/painel-administrativo',
  '/docs/category/impressoras': '/docs/category/resolver-problemas',
  '/docs/category/instalacao': '/docs/category/primeiros-passos',
  '/docs/category/integracoes': '/docs/category/painel-administrativo',
  '/docs/category/relatorios': '/docs/category/painel-administrativo',
};

/**
 * Converte caminho de arquivo para URL do Docusaurus
 */
function filePathToUrl(filePath) {
  // Remove extensão e converte para URL
  // docs/cadastros/como-aceitar-pedido.mdx -> /docs/cadastros/como-aceitar-pedido
  return '/' + filePath.replace(/\.mdx?$/, '').replace(/\\/g, '/');
}

/**
 * Encontra o novo arquivo para um ID WordPress
 */
function findNewFileForWpId(wpId) {
  const systems = fs.readdirSync(DOCS_DIR).filter(d => 
    fs.statSync(path.join(DOCS_DIR, d)).isDirectory()
  );
  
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
 * Extrai o ID WordPress do slug no arquivo novo
 */
function extractWpIdFromNewFile(filePath) {
  const match = path.basename(filePath).match(/wp-(\d+)\.mdx$/);
  return match ? parseInt(match[1], 10) : null;
}

/**
 * Extrai o título do arquivo no commit base
 */
function getTitleFromOldFile(filePath) {
  try {
    const content = execSync(
      `git show ${BASE_COMMIT}:"${filePath}" 2>/dev/null`,
      { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 }
    );
    const match = content.match(/^title:\s*"([^"]+)"/m);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * Gera todos os redirecionamentos
 */
function generateRedirects() {
  const redirects = [];
  const report = {
    renamed: [],
    deleted: [],
    categories: [],
    noMatch: [],
  };

  // Obter diff de arquivos
  const diffOutput = execSync(
    `git diff --name-status ${BASE_COMMIT} HEAD`,
    { cwd: path.join(__dirname, '..'), encoding: 'utf8' }
  );

  const lines = diffOutput.trim().split('\n');
  
  for (const line of lines) {
    const parts = line.split('\t');
    const status = parts[0];
    
    // Processar arquivos renomeados (R seguido de número de similaridade)
    if (status.startsWith('R') && parts.length >= 3) {
      const oldPath = parts[1];
      const newPath = parts[2];
      
      if (oldPath.endsWith('.mdx') && oldPath.startsWith('docs/')) {
        const oldUrl = filePathToUrl(oldPath);
        const wpId = extractWpIdFromNewFile(newPath);
        const newUrl = wpId ? findNewFileForWpId(wpId) : filePathToUrl(newPath);
        
        if (newUrl) {
          redirects.push({ from: oldUrl, to: newUrl });
          report.renamed.push({ old: oldUrl, new: newUrl });
        }
      }
    }
    
    // Processar arquivos deletados
    if (status === 'D' && parts.length >= 2) {
      const oldPath = parts[1];
      
      if (oldPath.endsWith('.mdx') && oldPath.startsWith('docs/')) {
        const oldUrl = filePathToUrl(oldPath);
        const title = getTitleFromOldFile(oldPath);
        
        // Tentar encontrar pelo título
        let newUrl = null;
        if (title && TITLE_TO_WP_ID[title]) {
          newUrl = findNewFileForWpId(TITLE_TO_WP_ID[title]);
        }
        
        if (newUrl) {
          redirects.push({ from: oldUrl, to: newUrl });
          report.deleted.push({ old: oldUrl, new: newUrl, title });
        } else if (oldPath.startsWith('docs/') && !oldPath.startsWith('blog/')) {
          // Fallback para a categoria correspondente
          const category = oldPath.split('/')[1];
          const fallbackUrl = CATEGORY_REDIRECTS[`/docs/category/${category}`] || '/docs/intro';
          redirects.push({ from: oldUrl, to: fallbackUrl });
          report.noMatch.push({ old: oldUrl, fallback: fallbackUrl, title: title || 'unknown' });
        }
      }
    }
  }

  // Adicionar redirecionamentos de categorias
  for (const [from, to] of Object.entries(CATEGORY_REDIRECTS)) {
    redirects.push({ from, to });
    report.categories.push({ from, to });
  }

  return { redirects, report };
}

/**
 * Gera o arquivo de configuração de redirecionamentos
 */
function generateRedirectsConfig() {
  const { redirects, report } = generateRedirects();
  
  // Gerar arquivo JSON de redirecionamentos
  const redirectsPath = path.join(__dirname, '..', 'redirects.json');
  fs.writeJsonSync(redirectsPath, redirects, { spaces: 2 });
  
  // Gerar relatório
  console.log('\n═══════════════════════════════════════════════');
  console.log('📋 RELATÓRIO DE REDIRECIONAMENTOS');
  console.log('═══════════════════════════════════════════════\n');
  
  console.log(`✅ Arquivos renomeados: ${report.renamed.length}`);
  console.log(`✅ Arquivos deletados com correspondente: ${report.deleted.length}`);
  console.log(`✅ Categorias redirecionadas: ${report.categories.length}`);
  console.log(`⚠️  Sem correspondente direto (fallback): ${report.noMatch.length}`);
  console.log(`📊 Total de redirecionamentos: ${redirects.length}\n`);
  
  if (report.noMatch.length > 0) {
    console.log('⚠️  Arquivos sem correspondente direto:');
    for (const item of report.noMatch) {
      console.log(`   ${item.old}`);
      console.log(`      Título: ${item.title}`);
      console.log(`      Fallback: ${item.fallback}\n`);
    }
  }
  
  console.log(`\n📄 Arquivo gerado: ${redirectsPath}`);
  
  return { redirects, report };
}

// Executar se chamado diretamente
if (require.main === module) {
  generateRedirectsConfig();
}

module.exports = { generateRedirects, generateRedirectsConfig };
