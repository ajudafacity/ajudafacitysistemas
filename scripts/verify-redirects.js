#!/usr/bin/env node
/**
 * Script para verificar redirecionamentos após o build
 * 
 * Este script DEVE FALHAR se houver problemas, porque com a resolução
 * dinâmica em tempo de build, qualquer erro indica um defeito real:
 * - Arquivo de redirect não gerado
 * - Destino não existe no build
 * 
 * A resolução de destinos acontece em scripts/resolve-redirects.js
 * durante o build, então este script apenas valida o resultado.
 */

const fs = require('fs-extra');
const path = require('path');

const BUILD_DIR = path.join(__dirname, '..', 'build');
const REDIRECTS_META_FILE = path.join(__dirname, '..', 'redirects-meta.json');

/**
 * Verifica se um arquivo de redirecionamento foi criado no build
 */
function checkRedirectFileExists(fromUrl) {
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
 * Verifica se o destino existe no build
 */
function checkDestinationExistsInBuild(toUrl) {
  const normalizedPath = toUrl.replace(/^\//, '');
  const possiblePaths = [
    path.join(BUILD_DIR, normalizedPath, 'index.html'),
    path.join(BUILD_DIR, normalizedPath + '.html'),
  ];
  
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      return true;
    }
  }
  return false;
}

/**
 * Lê o destino real de um arquivo de redirect
 */
function getRedirectDestination(filePath) {
  if (!fs.existsSync(filePath)) return null;
  
  const content = fs.readFileSync(filePath, 'utf8');
  
  // Extrair destino do meta refresh ou JavaScript
  const metaMatch = content.match(/url=([^"'>\s]+)/i);
  if (metaMatch) return metaMatch[1];
  
  const jsMatch = content.match(/window\.location\.href\s*=\s*['"]([^'"]+)['"]/);
  if (jsMatch) return jsMatch[1].replace(/['"]\s*\+.*$/, '');
  
  return null;
}

/**
 * Verifica todos os redirecionamentos no build
 */
function verifyRedirects() {
  console.log('\n═══════════════════════════════════════════════');
  console.log('🔍 VERIFICAÇÃO DE REDIRECIONAMENTOS (pós-build)');
  console.log('═══════════════════════════════════════════════\n');
  
  if (!fs.existsSync(BUILD_DIR)) {
    console.error('❌ Diretório de build não encontrado. Execute npm run build primeiro.');
    process.exit(1);
  }
  
  if (!fs.existsSync(REDIRECTS_META_FILE)) {
    console.log('ℹ️  Arquivo redirects-meta.json não encontrado. Nenhum redirecionamento configurado.');
    process.exit(0);
  }
  
  const meta = fs.readJsonSync(REDIRECTS_META_FILE);
  
  if (meta.length === 0) {
    console.log('ℹ️  Nenhum redirecionamento configurado.');
    process.exit(0);
  }
  
  let redirectFilesOk = 0;
  let destinationsOk = 0;
  const errors = [];
  
  for (const item of meta) {
    // 1. Verificar se arquivo de redirect foi gerado
    const redirectCheck = checkRedirectFileExists(item.from);
    if (!redirectCheck.exists) {
      errors.push({
        type: 'redirect_missing',
        from: item.from,
        expected: redirectCheck.path,
      });
      continue;
    }
    redirectFilesOk++;
    
    // 2. Verificar para onde o redirect aponta
    const actualDestination = getRedirectDestination(redirectCheck.path);
    if (!actualDestination) {
      errors.push({
        type: 'redirect_invalid',
        from: item.from,
        path: redirectCheck.path,
      });
      continue;
    }
    
    // 3. Verificar se o destino existe no build
    // Remover query string e hash para verificação
    const cleanDestination = actualDestination.split('?')[0].split('#')[0];
    if (!checkDestinationExistsInBuild(cleanDestination)) {
      errors.push({
        type: 'destination_missing',
        from: item.from,
        to: cleanDestination,
      });
      continue;
    }
    destinationsOk++;
  }
  
  // Relatório
  console.log('📊 RESUMO:');
  console.log(`   Total de redirecionamentos: ${meta.length}`);
  console.log(`   Arquivos de redirect gerados: ${redirectFilesOk}`);
  console.log(`   Destinos válidos: ${destinationsOk}`);
  console.log('');
  
  if (errors.length > 0) {
    console.log('❌ ERROS ENCONTRADOS:\n');
    
    const redirectMissing = errors.filter(e => e.type === 'redirect_missing');
    if (redirectMissing.length > 0) {
      console.log('   Arquivos de redirect não gerados:');
      for (const err of redirectMissing.slice(0, 10)) {
        console.log(`      ${err.from}`);
      }
      if (redirectMissing.length > 10) {
        console.log(`      ... e mais ${redirectMissing.length - 10}`);
      }
      console.log('');
    }
    
    const redirectInvalid = errors.filter(e => e.type === 'redirect_invalid');
    if (redirectInvalid.length > 0) {
      console.log('   Arquivos de redirect inválidos:');
      for (const err of redirectInvalid.slice(0, 10)) {
        console.log(`      ${err.from}`);
      }
      console.log('');
    }
    
    const destMissing = errors.filter(e => e.type === 'destination_missing');
    if (destMissing.length > 0) {
      console.log('   Destinos não encontrados no build:');
      for (const err of destMissing.slice(0, 10)) {
        console.log(`      ${err.from} → ${err.to}`);
      }
      if (destMissing.length > 10) {
        console.log(`      ... e mais ${destMissing.length - 10}`);
      }
      console.log('');
    }
    
    console.log('═══════════════════════════════════════════════');
    console.log('❌ VERIFICAÇÃO FALHOU - corrija os erros acima');
    console.log('═══════════════════════════════════════════════\n');
    process.exit(1);
  }
  
  console.log('═══════════════════════════════════════════════');
  console.log('✅ VERIFICAÇÃO PASSOU - todos os redirecionamentos OK');
  console.log('═══════════════════════════════════════════════\n');
  process.exit(0);
}

// Executar se chamado diretamente
if (require.main === module) {
  verifyRedirects();
}

module.exports = { verifyRedirects };
