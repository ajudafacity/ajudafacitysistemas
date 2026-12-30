/**
 * Mapeamento de artigos WordPress para sistemas na sidebar do Docusaurus.
 * 
 * COMO FUNCIONA:
 * 1. O script verifica primeiro se o ID do post está em `postOverrides`
 * 2. Se não, verifica se o título contém palavras-chave de `titleKeywords` 
 * 3. Se não, usa a categoria do WordPress mapeada em `wpCategoryToSystem`
 * 4. Se nada corresponder, vai para "outros"
 * 
 * PARA EDITAR:
 * - Adicione IDs específicos em `postOverrides` quando a lógica automática não funcionar
 * - Adicione palavras-chave em `titleKeywords` para detectar sistemas pelo título
 * - Os rótulos em `systemLabels` definem os nomes exibidos na sidebar (com acentos)
 */

const categoryMapping = {
  // Rótulos exibidos na sidebar (com acentos corretos)
  systemLabels: {
    'primeiros-passos': 'Primeiros passos',
    'painel-administrativo': 'Painel administrativo',
    'facity-pos': 'Facity POS',
    'app-garcom': 'App Garçom',
    'link-de-delivery': 'Link de Delivery',
    'resolver-problemas': 'Resolver problemas',
    'perguntas-frequentes': 'Perguntas frequentes (FAQ)',
    'outros': 'Outros artigos',
  },

  // Ordem de exibição na sidebar
  systemOrder: [
    'primeiros-passos',
    'painel-administrativo', 
    'facity-pos',
    'app-garcom',
    'link-de-delivery',
    'resolver-problemas',
    'perguntas-frequentes',
    'outros',
  ],

  // Mapeamento de categorias do WordPress para sistemas
  // Chave: nome da categoria no WP (case-insensitive)
  // Valor: slug do sistema no Docusaurus
  wpCategoryToSystem: {
    'cadastros': 'painel-administrativo',
    'configurações': 'painel-administrativo',
    'configuracoes': 'painel-administrativo',
    'relatórios': 'painel-administrativo',
    'relatorios': 'painel-administrativo',
    'impressoras': 'resolver-problemas',
    'instalação': 'primeiros-passos',
    'instalacao': 'primeiros-passos',
    'integrações': 'painel-administrativo',
    'integracoes': 'painel-administrativo',
  },

  // Palavras-chave no título que forçam um sistema específico
  // Verificadas antes do mapeamento de categoria
  // Ordem importa: a primeira correspondência vence
  titleKeywords: [
    // Facity POS - detectar artigos do POS mesmo em categoria errada
    { keywords: ['facity pos', 'no pos', 'do pos'], system: 'facity-pos' },
    { keywords: ['caixa no facity', 'abertura de caixa', 'fechamento de caixa', 'fechar o caixa', 'abrir o caixa'], system: 'facity-pos' },
    { keywords: ['mesas e cartões', 'mesas e cartoes', 'gerenciar mesas'], system: 'facity-pos' },
    { keywords: ['balcão e venda', 'balcao e venda', 'venda direta'], system: 'facity-pos' },
    { keywords: ['delivery no facity pos', 'pedidos de delivery'], system: 'facity-pos' },
    
    // App Garçom
    { keywords: ['app garçom', 'app garcom', 'app dos garçons', 'app dos garcons', 'garçom'], system: 'app-garcom' },
    
    // Link de Delivery / Cardápio Digital
    { keywords: ['cardápio digital', 'cardapio digital', 'link de delivery', 'delivery online'], system: 'link-de-delivery' },
    { keywords: ['link no stories', 'stories do instagram'], system: 'link-de-delivery' },
    
    // Resolver problemas
    { keywords: ['não imprime', 'nao imprime', 'impressora não', 'impressora nao'], system: 'resolver-problemas' },
    { keywords: ['não consigo', 'nao consigo', 'problema'], system: 'resolver-problemas' },
    { keywords: ['ip da impressora'], system: 'resolver-problemas' },
    
    // Primeiros passos
    { keywords: ['baixar e instalar', 'como instalar'], system: 'primeiros-passos' },
    { keywords: ['primeiros passos', 'começar', 'comecar'], system: 'primeiros-passos' },
  ],

  // Sobrescritas específicas por ID do post WordPress
  // Use quando a lógica automática não funciona para um artigo específico
  // Formato: wpPostId: 'sistema-slug'
  postOverrides: {
    // Artigos do POS que estão na categoria Cadastros no WP
    2106: 'facity-pos', // Como controlar o Caixa no Facity POS
    2108: 'facity-pos', // Como gerenciar Mesas e Cartões no Facity POS
    2110: 'facity-pos', // Como abrir e fechar a loja no Facity POS
    2134: 'facity-pos', // Como lançar e gerenciar pedidos de Delivery no Facity POS
    2160: 'facity-pos', // Como usar Balcão e Venda Direta no Facity POS
    2162: 'facity-pos', // Como configurar o Facity POS
    
    // Artigos de cadastro/painel administrativo
    2177: 'painel-administrativo', // Como cadastrar um produto simples (Coca-Cola)
    2254: 'painel-administrativo', // Como cadastrar um Hambúrguer
    2273: 'painel-administrativo', // Como cadastrar um Açaí
    
    // App Garçom
    1891: 'facity-pos', // Como Aceitar Pedidos Delivery no Facity POS (apesar do título antigo)
  },
};

/**
 * Determina o sistema de um artigo baseado no ID, título e categorias.
 * @param {number} wpPostId - ID do post no WordPress
 * @param {string} title - Título do artigo
 * @param {string[]} categories - Array de nomes de categorias do WordPress
 * @returns {string} - Slug do sistema (ex: 'facity-pos')
 */
function getSystemForPost(wpPostId, title, categories = []) {
  // 1. Verificar sobrescrita por ID
  if (categoryMapping.postOverrides[wpPostId]) {
    return categoryMapping.postOverrides[wpPostId];
  }

  // 2. Verificar palavras-chave no título
  const titleLower = (title || '').toLowerCase();
  for (const rule of categoryMapping.titleKeywords) {
    for (const keyword of rule.keywords) {
      if (titleLower.includes(keyword.toLowerCase())) {
        return rule.system;
      }
    }
  }

  // 3. Mapear pela categoria do WordPress (primeira categoria)
  if (categories.length > 0) {
    const primaryCategory = categories[0].toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    
    for (const [wpCat, system] of Object.entries(categoryMapping.wpCategoryToSystem)) {
      const wpCatNormalized = wpCat.toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      
      if (primaryCategory === wpCatNormalized || primaryCategory.includes(wpCatNormalized)) {
        return system;
      }
    }
  }

  // 4. Fallback
  return 'outros';
}

/**
 * Retorna o rótulo de exibição para um sistema.
 * @param {string} systemSlug - Slug do sistema
 * @returns {string} - Rótulo formatado com acentos
 */
function getSystemLabel(systemSlug) {
  return categoryMapping.systemLabels[systemSlug] || systemSlug;
}

/**
 * Retorna a ordem dos sistemas para a sidebar.
 * @returns {string[]} - Array de slugs na ordem correta
 */
function getSystemOrder() {
  return categoryMapping.systemOrder;
}

module.exports = {
  categoryMapping,
  getSystemForPost,
  getSystemLabel,
  getSystemOrder,
};
