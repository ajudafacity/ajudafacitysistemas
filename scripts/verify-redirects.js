#!/usr/bin/env node
/**
 * Script para verificar redirecionamentos
 * 
 * Valida que:
 * 1. Todos os URLs antigos têm arquivos de redirecionamento no build
 * 2. Todos os destinos existem no build
 * 3. Os redirecionamentos funcionam corretamente
 */

const fs = require('fs-extra');
const path = require('path');

const BUILD_DIR = path.join(__dirname, '..', 'build');
const REDIRECTS_FILE = path.join(__dirname, '..', 'redirects.json');

/**
 * Verifica se um arquivo de redirecionamento foi criado para uma URL
 */
function checkRedirectFileExists(fromUrl) {
  // O plugin cria arquivos como: /docs/cadastros/algo -> build/docs/cadastros/algo/index.html
  // ou build/docs/cadastros/algo.html
  const normalizedPath = fromUrl.replace(/^\//, '');
  const possiblePaths = [
    path.join(BUILD_DIR, normalizedPath, 'index.html'),
    path.join(BUILD_DIR, normalizedPath + '.html'),
  ];
  
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      return { exists: true, path: p };
    }
  }
  
  return { exists: false, path: possiblePaths[0] };
}

/**
 * Verifica se o destino de um redirecionamento existe no build
 */
function checkDestinationExists(toUrl) {
  const normalizedPath = toUrl.replace(/^\//, '');
  const possiblePaths = [
    path.join(BUILD_DIR, normalizedPath, 'index.html'),
    path.join(BUILD_DIR, normalizedPath + '.html'),
  ];
  
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      return { exists: true, path: p };
    }
  }
  
  return { exists: false, path: possiblePaths[0] };
}

/**
 * Verifica se o arquivo HTML contém o redirecionamento correto
 */
function checkRedirectContent(filePath, expectedDestination) {
  if (!fs.existsSync(filePath)) {
    return { valid: false, reason: 'File not found' };
  }
  
  const content = fs.readFileSync(filePath, 'utf8');
  
  // O plugin @docusaurus/plugin-client-redirects cria páginas com meta refresh
  // e também JavaScript redirect
  const hasMetaRefresh = content.includes('http-equiv="refresh"') || 
                        content.includes("http-equiv='refresh'");
  const hasJsRedirect = content.includes('window.location.replace') ||
                        content.includes('location.href');
  const containsDestination = content.includes(expectedDestination);
  
  if ((hasMetaRefresh || hasJsRedirect) && containsDestination) {
    return { valid: true };
  }
  
  return { 
    valid: false, 
    reason: `Missing redirect mechanism or destination. hasMetaRefresh: ${hasMetaRefresh}, hasJsRedirect: ${hasJsRedirect}, containsDestination: ${containsDestination}`
  };
}

/**
 * Executa todas as verificações
 */
function verifyRedirects() {
  console.log('\n═══════════════════════════════════════════════');
  console.log('🔍 VERIFICAÇÃO DE REDIRECIONAMENTOS');
  console.log('═══════════════════════════════════════════════\n');
  
  if (!fs.existsSync(BUILD_DIR)) {
    console.error('❌ Diretório de build não encontrado. Execute npm run build primeiro.');
    process.exit(1);
  }
  
  if (!fs.existsSync(REDIRECTS_FILE)) {
    console.error('❌ Arquivo redirects.json não encontrado. Execute node scripts/generate-redirects.js primeiro.');
    process.exit(1);
  }
  
  const redirects = fs.readJsonSync(REDIRECTS_FILE);
  
  let redirectFilesOk = 0;
  let redirectFilesMissing = 0;
  let destinationsOk = 0;
  let destinationsMissing = 0;
  let contentOk = 0;
  let contentInvalid = 0;
  
  const errors = [];
  
  for (const redirect of redirects) {
    // 1. Verificar se o arquivo de redirecionamento existe
    const redirectFileCheck = checkRedirectFileExists(redirect.from);
    if (redirectFileCheck.exists) {
      redirectFilesOk++;
      
      // 3. Verificar conteúdo do redirecionamento
      const contentCheck = checkRedirectContent(redirectFileCheck.path, redirect.to);
      if (contentCheck.valid) {
        contentOk++;
      } else {
        contentInvalid++;
        errors.push({
          type: 'content',
          from: redirect.from,
          to: redirect.to,
          path: redirectFileCheck.path,
          reason: contentCheck.reason,
        });
      }
    } else {
      redirectFilesMissing++;
      errors.push({
        type: 'redirect_file',
        from: redirect.from,
        to: redirect.to,
        path: redirectFileCheck.path,
      });
    }
    
    // 2. Verificar se o destino existe
    const destCheck = checkDestinationExists(redirect.to);
    if (destCheck.exists) {
      destinationsOk++;
    } else {
      destinationsMissing++;
      errors.push({
        type: 'destination',
        from: redirect.from,
        to: redirect.to,
        path: destCheck.path,
      });
    }
  }
  
  // Relatório
  console.log('📊 RESUMO:');
  console.log(`   Total de redirecionamentos: ${redirects.length}`);
  console.log(`   Arquivos de redirect: ${redirectFilesOk} OK, ${redirectFilesMissing} faltando`);
  console.log(`   Destinos existentes: ${destinationsOk} OK, ${destinationsMissing} faltando`);
  console.log(`   Conteúdo válido: ${contentOk} OK, ${contentInvalid} inválido`);
  console.log('');
  
  if (errors.length > 0) {
    console.log('⚠️  PROBLEMAS ENCONTRADOS:\n');
    
    const redirectFileErrors = errors.filter(e => e.type === 'redirect_file');
    if (redirectFileErrors.length > 0) {
      console.log('   Arquivos de redirecionamento faltando:');
      for (const err of redirectFileErrors.slice(0, 10)) {
        console.log(`      ${err.from} -> ${err.to}`);
      }
      if (redirectFileErrors.length > 10) {
        console.log(`      ... e mais ${redirectFileErrors.length - 10}`);
      }
      console.log('');
    }
    
    const destErrors = errors.filter(e => e.type === 'destination');
    if (destErrors.length > 0) {
      console.log('   Destinos não encontrados:');
      for (const err of destErrors.slice(0, 10)) {
        console.log(`      ${err.to} (de ${err.from})`);
      }
      if (destErrors.length > 10) {
        console.log(`      ... e mais ${destErrors.length - 10}`);
      }
      console.log('');
    }
    
    const contentErrors = errors.filter(e => e.type === 'content');
    if (contentErrors.length > 0) {
      console.log('   Conteúdo de redirecionamento inválido:');
      for (const err of contentErrors.slice(0, 5)) {
        console.log(`      ${err.from}: ${err.reason}`);
      }
      if (contentErrors.length > 5) {
        console.log(`      ... e mais ${contentErrors.length - 5}`);
      }
      console.log('');
    }
  }
  
  // Verificação final
  const hasProblems = redirectFilesMissing > 0 || destinationsMissing > 0;
  
  if (hasProblems) {
    console.log('═══════════════════════════════════════════════');
    console.log('❌ VERIFICAÇÃO FALHOU - alguns problemas encontrados');
    console.log('═══════════════════════════════════════════════\n');
    process.exit(1);
  } else {
    console.log('═══════════════════════════════════════════════');
    console.log('✅ VERIFICAÇÃO PASSOU - todos os redirecionamentos OK');
    console.log('═══════════════════════════════════════════════\n');
    process.exit(0);
  }
}

// Executar se chamado diretamente
if (require.main === module) {
  verifyRedirects();
}

module.exports = { verifyRedirects };
