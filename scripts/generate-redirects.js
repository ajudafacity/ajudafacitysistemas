#!/usr/bin/env node
/**
 * Script para gerar redirecionamentos de URLs antigas para novas
 * 
 * IMPORTANTE: Este script é de USO ÚNICO durante a migração inicial.
 * Após o merge, ele NÃO deve ser executado novamente, pois apagaria
 * o mapeamento histórico. O arquivo redirects.json deve ser mantido
 * manualmente ou protegido contra sobrescrita.
 * 
 * Se precisar adicionar novos redirecionamentos no futuro, edite
 * o arquivo redirects.json diretamente.
 * 
 * Este script:
 * 1. Analisa os arquivos antigos no commit base da migração
 * 2. Mapeia para os novos destinos baseado no ID do WordPress
 * 3. Gera configuração para o plugin de redirecionamento do Docusaurus
 */

const fs = require('fs-extra');
const path = require('path');
const { execSync } = require('child_process');

// Commit base da migração - NÃO ALTERAR após merge
const BASE_COMMIT = '1d041463aac52010fcef1f5ddd5bbeea8bf3b00c';
const DOCS_DIR = path.join(__dirname, '..', 'docs');
const REDIRECTS_FILE = path.join(__dirname, '..', 'redirects.json');
const REDIRECTS_META_FILE = path.join(__dirname, '..', 'redirects-meta.json');

// Mapeamento de títulos antigos para IDs WordPress
// Usado para arquivos deletados que eram duplicatas
const TITLE_TO_WP_ID = {
  'Como autorizar a integração com ifood?': 1910,
  'Como configurar senhas de retirada?': 1469,
  'Como criar chave do Google Maps e configurar taxa de entrega (Km)?': 368,
  // "Como criar opcionais e colocar na seção?" -> wp-1972 (NÃO wp-258 que é "no produto")
  'Como criar opcionais e colocar na seção?': 1972,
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

/**
 * Verifica se o arquivo redirects.json já existe e tem conteúdo
 * Para evitar sobrescrita acidental após o merge
 */
function checkExistingRedirects() {
  if (fs.existsSync(REDIRECTS_FILE)) {
    const existing = fs.readJsonSync(REDIRECTS_FILE);
    if (existing.length > 0) {
      console.log('\n⚠️  ATENÇÃO: O arquivo redirects.json já existe com', existing.length, 'redirecionamentos.');
      console.log('   Este script é de USO ÚNICO durante a migração inicial.');
      console.log('   Para adicionar novos redirecionamentos, edite o arquivo diretamente.');
      console.log('\n   Use --force para sobrescrever (CUIDADO: perderá o mapeamento histórico).\n');
      
      if (!process.argv.includes('--force')) {
        process.exit(0);
      }
      console.log('   --force detectado, sobrescrevendo...\n');
    }
  }
}

/**
 * Converte caminho de arquivo para URL do Docusaurus
 */
function filePathToUrl(filePath) {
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
  const redirects = [];      // Para o plugin (apenas from/to)
  const redirectsMeta = [];  // Metadados com wpId para verify-redirects
  const report = {
    renamed: [],
    deleted: [],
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
          // Plugin só aceita from/to
          redirects.push({ from: oldUrl, to: newUrl });
          // Metadados separados para o verify
          redirectsMeta.push({ from: oldUrl, to: newUrl, wpId: wpId });
          report.renamed.push({ old: oldUrl, new: newUrl, wpId });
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
        let wpId = null;
        let newUrl = null;
        if (title && TITLE_TO_WP_ID[title]) {
          wpId = TITLE_TO_WP_ID[title];
          newUrl = findNewFileForWpId(wpId);
        }
        
        if (newUrl) {
          redirects.push({ from: oldUrl, to: newUrl });
          redirectsMeta.push({ from: oldUrl, to: newUrl, wpId: wpId });
          report.deleted.push({ old: oldUrl, new: newUrl, title, wpId });
        } else if (oldPath.startsWith('docs/') && !oldPath.startsWith('blog/')) {
          // Fallback para a página inicial do manual
          redirects.push({ from: oldUrl, to: '/docs/intro' });
          redirectsMeta.push({ from: oldUrl, to: '/docs/intro', wpId: null });
          report.noMatch.push({ old: oldUrl, fallback: '/docs/intro', title: title || 'unknown' });
        }
      }
    }
  }

  // NÃO adicionar redirecionamentos de categorias antigas - elas nunca existiram no site

  return { redirects, redirectsMeta, report };
}

/**
 * Gera o arquivo de configuração de redirecionamentos
 */
function generateRedirectsConfig() {
  checkExistingRedirects();
  
  const { redirects, redirectsMeta, report } = generateRedirects();
  
  // Gerar arquivo JSON para o plugin (apenas from/to)
  fs.writeJsonSync(REDIRECTS_FILE, redirects, { spaces: 2 });
  
  // Gerar arquivo de metadados para o verify-redirects
  fs.writeJsonSync(REDIRECTS_META_FILE, redirectsMeta, { spaces: 2 });
  
  // Gerar relatório
  console.log('\n═══════════════════════════════════════════════');
  console.log('📋 RELATÓRIO DE REDIRECIONAMENTOS');
  console.log('═══════════════════════════════════════════════\n');
  
  console.log(`✅ Arquivos renomeados: ${report.renamed.length}`);
  console.log(`✅ Arquivos deletados com correspondente: ${report.deleted.length}`);
  console.log(`⚠️  Sem correspondente direto (fallback): ${report.noMatch.length}`);
  console.log(`📊 Total de redirecionamentos: ${redirects.length}\n`);
  
  if (report.noMatch.length > 0) {
    console.log('⚠️  Arquivos sem correspondente direto (redirecionados para /docs/intro):');
    for (const item of report.noMatch) {
      console.log(`   ${item.old}`);
      console.log(`      Título: ${item.title}\n`);
    }
  }
  
  console.log(`\n📄 Arquivos gerados:`);
  console.log(`   ${REDIRECTS_FILE} (para o plugin)`);
  console.log(`   ${REDIRECTS_META_FILE} (metadados para verificação)`);
  console.log('\n⚠️  IMPORTANTE: Este script é de uso único. Não execute novamente após o merge.');
  console.log('   Para adicionar novos redirecionamentos, edite os arquivos diretamente.\n');
  
  return { redirects, redirectsMeta, report };
}

// Executar se chamado diretamente
if (require.main === module) {
  generateRedirectsConfig();
}

module.exports = { generateRedirects, generateRedirectsConfig };
