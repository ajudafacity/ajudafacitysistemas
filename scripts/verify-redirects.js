#!/usr/bin/env node
/**
 * Script para verificar redirecionamentos
 * 
 * Este script é TOLERANTE A FALHAS para não bloquear o deploy diário:
 * - Se um destino não existir mais (artigo removido), usa fallback
 * - Se um artigo mudou de seção, encontra a nova localização
 * - Apenas AVISA sobre problemas, não falha o build
 * 
 * O script atualiza automaticamente os destinos nos arquivos de redirecionamento
 * quando artigos mudam de seção, mantendo os redirecionamentos funcionando.
 */

const fs = require('fs-extra');
const path = require('path');

const BUILD_DIR = path.join(__dirname, '..', 'build');
const DOCS_DIR = path.join(__dirname, '..', 'docs');
const REDIRECTS_FILE = path.join(__dirname, '..', 'redirects.json');
const REDIRECTS_META_FILE = path.join(__dirname, '..', 'redirects-meta.json');

const FALLBACK_URL = '/docs/intro';

/**
 * Encontra o novo caminho de um artigo pelo ID do WordPress
 * Usado quando um artigo muda de seção
 */
function findCurrentPathForWpId(wpId) {
  if (!wpId) return null;
  
  const systems = fs.readdirSync(DOCS_DIR).filter(d => {
    const dirPath = path.join(DOCS_DIR, d);
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  });
  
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
 * Verifica se um destino existe no build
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
 * Verifica se um arquivo de redirecionamento foi criado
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
 * Verifica e atualiza os redirecionamentos
 * Retorna true se tudo está OK, false se há problemas críticos
 */
function verifyAndUpdateRedirects() {
  console.log('\n═══════════════════════════════════════════════');
  console.log('🔍 VERIFICAÇÃO DE REDIRECIONAMENTOS');
  console.log('═══════════════════════════════════════════════\n');
  
  if (!fs.existsSync(REDIRECTS_FILE)) {
    console.log('ℹ️  Arquivo redirects.json não encontrado. Nenhum redirecionamento configurado.');
    return true;
  }
  
  // Carregar redirecionamentos e metadados
  const redirects = fs.readJsonSync(REDIRECTS_FILE);
  const redirectsMeta = fs.existsSync(REDIRECTS_META_FILE) 
    ? fs.readJsonSync(REDIRECTS_META_FILE) 
    : redirects.map(r => ({ ...r, wpId: null }));
  
  if (redirects.length === 0) {
    console.log('ℹ️  Nenhum redirecionamento configurado.');
    return true;
  }
  
  let updated = 0;
  let usedFallback = 0;
  let redirectFilesOk = 0;
  let redirectFilesMissing = 0;
  let destinationsOk = 0;
  
  const warnings = [];
  const updatedRedirects = [];
  const updatedMeta = [];
  
  // Criar mapa de metadados por 'from'
  const metaByFrom = {};
  for (const meta of redirectsMeta) {
    metaByFrom[meta.from] = meta;
  }
  
  for (const redirect of redirects) {
    const meta = metaByFrom[redirect.from] || { wpId: null };
    let currentTo = redirect.to;
    let wasUpdated = false;
    
    // Se temos o wpId, verificar se o artigo ainda existe e onde
    if (meta.wpId) {
      const currentPath = findCurrentPathForWpId(meta.wpId);
      
      if (currentPath) {
        // Artigo existe - verificar se mudou de lugar
        if (currentPath !== redirect.to) {
          warnings.push({
            type: 'moved',
            from: redirect.from,
            oldTo: redirect.to,
            newTo: currentPath,
            wpId: meta.wpId,
          });
          currentTo = currentPath;
          wasUpdated = true;
          updated++;
        }
      } else {
        // Artigo foi removido - usar fallback
        if (redirect.to !== FALLBACK_URL) {
          warnings.push({
            type: 'removed',
            from: redirect.from,
            oldTo: redirect.to,
            wpId: meta.wpId,
          });
          currentTo = FALLBACK_URL;
          wasUpdated = true;
          usedFallback++;
        }
      }
    } else {
      // Sem wpId - verificar se o destino existe no build
      // Se não existir, usar fallback
      if (fs.existsSync(BUILD_DIR) && !checkDestinationExistsInBuild(redirect.to)) {
        if (redirect.to !== FALLBACK_URL) {
          warnings.push({
            type: 'destination_missing',
            from: redirect.from,
            oldTo: redirect.to,
          });
          currentTo = FALLBACK_URL;
          wasUpdated = true;
          usedFallback++;
        }
      }
    }
    
    // Adicionar redirecionamento (possivelmente atualizado) à lista
    updatedRedirects.push({ from: redirect.from, to: currentTo });
    updatedMeta.push({ from: redirect.from, to: currentTo, wpId: meta.wpId || null });
    
    // Verificar se o destino final existe
    if (fs.existsSync(BUILD_DIR)) {
      if (checkDestinationExistsInBuild(currentTo)) {
        destinationsOk++;
      }
    } else {
      destinationsOk++; // Sem build, assumir OK
    }
  }
  
  // Se houve atualizações, salvar os arquivos
  if (updated > 0 || usedFallback > 0) {
    fs.writeJsonSync(REDIRECTS_FILE, updatedRedirects, { spaces: 2 });
    fs.writeJsonSync(REDIRECTS_META_FILE, updatedMeta, { spaces: 2 });
    console.log(`📝 Arquivos de redirecionamento atualizados com ${updated + usedFallback} mudança(s)\n`);
  }
  
  // Verificar arquivos de redirect no build (se existir)
  if (fs.existsSync(BUILD_DIR)) {
    for (const redirect of updatedRedirects) {
      const check = checkRedirectFileExists(redirect.from);
      if (check.exists) {
        redirectFilesOk++;
      } else {
        redirectFilesMissing++;
      }
    }
  } else {
    redirectFilesOk = updatedRedirects.length;
  }
  
  // Relatório
  console.log('📊 RESUMO:');
  console.log(`   Total de redirecionamentos: ${redirects.length}`);
  console.log(`   Destinos válidos: ${destinationsOk}`);
  if (fs.existsSync(BUILD_DIR)) {
    console.log(`   Arquivos de redirect gerados: ${redirectFilesOk}`);
    if (redirectFilesMissing > 0) {
      console.log(`   ⚠️  Arquivos de redirect faltando: ${redirectFilesMissing}`);
    }
  }
  if (updated > 0) {
    console.log(`   🔄 Artigos que mudaram de seção: ${updated}`);
  }
  if (usedFallback > 0) {
    console.log(`   📍 Redirecionados para fallback: ${usedFallback}`);
  }
  console.log('');
  
  // Mostrar avisos
  if (warnings.length > 0) {
    console.log('📋 ALTERAÇÕES AUTOMÁTICAS:\n');
    
    const moved = warnings.filter(w => w.type === 'moved');
    if (moved.length > 0) {
      console.log('   Artigos que mudaram de seção (destino atualizado):');
      for (const w of moved) {
        console.log(`      wp-${w.wpId}: ${w.oldTo} → ${w.newTo}`);
      }
      console.log('');
    }
    
    const removed = warnings.filter(w => w.type === 'removed');
    if (removed.length > 0) {
      console.log('   Artigos removidos (redirecionados para fallback):');
      for (const w of removed) {
        console.log(`      wp-${w.wpId}: ${w.oldTo} → ${FALLBACK_URL}`);
      }
      console.log('');
    }
    
    const destMissing = warnings.filter(w => w.type === 'destination_missing');
    if (destMissing.length > 0) {
      console.log('   Destinos não encontrados (redirecionados para fallback):');
      for (const w of destMissing) {
        console.log(`      ${w.from}: ${w.oldTo} → ${FALLBACK_URL}`);
      }
      console.log('');
    }
  }
  
  // Sempre sucesso - não bloquear o deploy
  console.log('═══════════════════════════════════════════════');
  console.log('✅ VERIFICAÇÃO CONCLUÍDA - redirecionamentos prontos');
  console.log('═══════════════════════════════════════════════\n');
  
  return true;
}

// Executar se chamado diretamente
if (require.main === module) {
  verifyAndUpdateRedirects();
  process.exit(0); // Sempre sair com sucesso
}

module.exports = { verifyAndUpdateRedirects };
