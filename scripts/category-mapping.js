/**
 * Mapeamento de artigos WordPress para as 10 áreas da Central de Ajuda
 * (mesmas áreas da página inicial do manual.facity.com.br).
 *
 * COMO FUNCIONA (nesta ordem):
 * a) Se o post tiver categorias do WordPress cujo slug é uma das áreas
 *    (o slug "impressora" do WP corresponde à área "impressao"):
 *    - uma só → usa essa área;
 *    - várias → se postAreaById apontar para uma delas, usa o ID; senão a primeira.
 * b) Senão, usa o mapa fixo por ID do post (postAreaById).
 * c) Senão, usa as categorias antigas do WordPress (legacyCategoryToArea).
 *    Em último caso, "comece-por-aqui".
 *
 * A área NUNCA é decidida pelas palavras do título.
 *
 * PARA EDITAR:
 * - Os rótulos em areaLabels e as descrições em areaDescriptions aparecem na sidebar
 *   e nas páginas de cada área.
 * - A ordem em areaOrder define a ordem na sidebar.
 */

const categoryMapping = {
  // Rótulos exibidos na sidebar
  areaLabels: {
    'comece-por-aqui': 'Comece por aqui',
    'operacao-diaria': 'Operação diária',
    'vendas-e-pedidos': 'Vendas e pedidos',
    'cardapio-e-produtos': 'Cardápio e produtos',
    'aplicativos': 'Aplicativos',
    'configuracoes': 'Configurações',
    'equipe-e-usuarios': 'Equipe e usuários',
    'impressao': 'Impressão',
    'relatorios': 'Relatórios',
    'divulgacao-e-integracoes': 'Divulgação e integrações',
  },

  // Descrições das páginas de cada área
  areaDescriptions: {
    'comece-por-aqui': 'Comece aqui: instale o sistema, preencha os dados da loja e prepare tudo para o primeiro atendimento.',
    'operacao-diaria': 'Rotina do dia: abrir e fechar o caixa e a loja, cuidar das mesas e usar atalhos.',
    'vendas-e-pedidos': 'Lance e acompanhe pedidos de delivery, balcão e mesas, e receba os pagamentos.',
    'cardapio-e-produtos': 'Monte seu cardápio com seções, produtos, fotos, opcionais, pizzas e combos, e controle o estoque.',
    'aplicativos': 'Instale e use o App Garçom no celular e divulgue seu cardápio digital.',
    'configuracoes': 'Ajuste os dados da loja, horários, formas de pagamento, taxas de entrega e o Facity POS.',
    'equipe-e-usuarios': 'Crie o acesso de cada funcionário e defina o que cada pessoa pode fazer no sistema.',
    'impressao': 'Configure as impressoras do caixa e da produção e descubra o endereço da impressora.',
    'relatorios': 'Consulte vendas, fechamentos de caixa, comissões e entregas para acompanhar o movimento da loja.',
    'divulgacao-e-integracoes': 'Crie promoções, envie mensagens aos clientes e conecte a Facity ao WhatsApp, iFood e Mercado Pago.',
  },

  // Ordem de exibição na sidebar
  areaOrder: [
    'comece-por-aqui',
    'operacao-diaria',
    'vendas-e-pedidos',
    'cardapio-e-produtos',
    'aplicativos',
    'configuracoes',
    'equipe-e-usuarios',
    'impressao',
    'relatorios',
    'divulgacao-e-integracoes',
  ],

  // a) Slugs de categoria do WordPress que já são áreas.
  //    No WP a área Impressão mantém o slug "impressora".
  //    Com legacyAreaSlugsActive=true (após a reorganização do WP), os slugs
  //    "configuracoes", "relatorios" e "impressora" também contam como área.
  //    Se um post tiver várias categorias-área, e postAreaById apontar para uma
  //    delas, usa o mapa por ID (área principal); senão, a primeira vence.
  legacyAreaSlugsActive: true,
  ambiguousAreaSlugs: ['configuracoes', 'relatorios', 'impressora'],

  wpAreaSlugToArea: {
    'comece-por-aqui': 'comece-por-aqui',
    'operacao-diaria': 'operacao-diaria',
    'vendas-e-pedidos': 'vendas-e-pedidos',
    'cardapio-e-produtos': 'cardapio-e-produtos',
    'aplicativos': 'aplicativos',
    'configuracoes': 'configuracoes',
    'equipe-e-usuarios': 'equipe-e-usuarios',
    'impressora': 'impressao',
    'impressao': 'impressao',
    'relatorios': 'relatorios',
    'divulgacao-e-integracoes': 'divulgacao-e-integracoes',
  },

  // b) Mapa fixo por ID do post WordPress (área principal da proposta de reorganização)
  postAreaById: {
    6: 'cardapio-e-produtos',
    35: 'cardapio-e-produtos',
    132: 'cardapio-e-produtos',
    166: 'cardapio-e-produtos',
    207: 'cardapio-e-produtos',
    258: 'cardapio-e-produtos',
    272: 'cardapio-e-produtos',
    295: 'impressao',
    302: 'configuracoes',
    311: 'divulgacao-e-integracoes',
    320: 'divulgacao-e-integracoes',
    328: 'divulgacao-e-integracoes',
    338: 'divulgacao-e-integracoes',
    368: 'configuracoes',
    385: 'equipe-e-usuarios',
    396: 'equipe-e-usuarios',
    410: 'equipe-e-usuarios',
    419: 'equipe-e-usuarios',
    428: 'vendas-e-pedidos',
    448: 'comece-por-aqui',
    462: 'aplicativos',
    477: 'vendas-e-pedidos',
    489: 'vendas-e-pedidos',
    508: 'vendas-e-pedidos',
    522: 'vendas-e-pedidos',
    550: 'equipe-e-usuarios',
    684: 'equipe-e-usuarios',
    696: 'equipe-e-usuarios',
    707: 'equipe-e-usuarios',
    727: 'cardapio-e-produtos',
    739: 'cardapio-e-produtos',
    749: 'cardapio-e-produtos',
    759: 'cardapio-e-produtos',
    800: 'cardapio-e-produtos',
    821: 'comece-por-aqui',
    833: 'configuracoes',
    841: 'configuracoes',
    850: 'configuracoes',
    857: 'relatorios',
    871: 'relatorios',
    889: 'relatorios',
    902: 'relatorios',
    909: 'relatorios',
    913: 'equipe-e-usuarios',
    927: 'relatorios',
    935: 'relatorios',
    938: 'relatorios',
    947: 'relatorios',
    954: 'relatorios',
    972: 'relatorios',
    979: 'relatorios',
    1040: 'cardapio-e-produtos',
    1052: 'aplicativos',
    1069: 'divulgacao-e-integracoes',
    1097: 'divulgacao-e-integracoes',
    1101: 'cardapio-e-produtos',
    1111: 'cardapio-e-produtos',
    1168: 'divulgacao-e-integracoes',
    1175: 'cardapio-e-produtos',
    1215: 'equipe-e-usuarios',
    1335: 'cardapio-e-produtos',
    1353: 'aplicativos',
    1367: 'cardapio-e-produtos',
    1401: 'divulgacao-e-integracoes',
    1407: 'configuracoes',
    1439: 'cardapio-e-produtos',
    1454: 'cardapio-e-produtos',
    1469: 'configuracoes',
    1491: 'configuracoes',
    1499: 'cardapio-e-produtos',
    1526: 'comece-por-aqui',
    1568: 'divulgacao-e-integracoes',
    1593: 'divulgacao-e-integracoes',
    1619: 'impressao',
    1643: 'cardapio-e-produtos',
    1660: 'divulgacao-e-integracoes',
    1705: 'aplicativos',
    1765: 'divulgacao-e-integracoes',
    1803: 'cardapio-e-produtos',
    1805: 'comece-por-aqui',
    1813: 'operacao-diaria',
    1817: 'cardapio-e-produtos',
    1843: 'cardapio-e-produtos',
    1880: 'comece-por-aqui',
    1891: 'vendas-e-pedidos',
    1910: 'divulgacao-e-integracoes',
    1920: 'configuracoes',
    1929: 'configuracoes',
    1972: 'cardapio-e-produtos',
    1998: 'impressao',
    2010: 'cardapio-e-produtos',
    2024: 'operacao-diaria',
    2031: 'cardapio-e-produtos',
    2034: 'divulgacao-e-integracoes',
    2073: 'cardapio-e-produtos',
    2106: 'operacao-diaria',
    2108: 'operacao-diaria',
    2110: 'operacao-diaria',
    2134: 'vendas-e-pedidos',
    2160: 'vendas-e-pedidos',
    2162: 'configuracoes',
    2177: 'cardapio-e-produtos',
    2254: 'cardapio-e-produtos',
    2273: 'cardapio-e-produtos',
    2314: 'vendas-e-pedidos',
  },

  // c) Categorias antigas do WordPress (por slug) → área
  legacyCategoryToArea: {
    'cadastros': 'cardapio-e-produtos',
    'instalacao': 'comece-por-aqui',
    'integracoes': 'divulgacao-e-integracoes',
    'impressora': 'impressao',
    'impressoras': 'impressao',
    'configuracoes': 'configuracoes',
    'relatorios': 'relatorios',
  },

  defaultArea: 'comece-por-aqui',
};

function normalizeSlug(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Determina a área de um artigo.
 * @param {number} wpPostId - ID do post no WordPress
 * @param {Array<{slug?: string, name?: string}|string>} categories - Categorias do WordPress
 *   (objetos com slug, ou slugs/nomes em texto)
 * @returns {string} - Slug da área (ex: 'cardapio-e-produtos')
 */
function getAreaForPost(wpPostId, categories = []) {
  const slugs = (categories || []).map(c =>
    normalizeSlug(typeof c === 'string' ? c : (c && (c.slug || c.name)) || '')
  );

  // a) Categorias do WP que já são áreas
  const matchedAreas = [];
  for (const slug of slugs) {
    if (categoryMapping.wpAreaSlugToArea[slug]) {
      if (!categoryMapping.legacyAreaSlugsActive && categoryMapping.ambiguousAreaSlugs.includes(slug)) {
        continue;
      }
      const area = categoryMapping.wpAreaSlugToArea[slug];
      if (!matchedAreas.includes(area)) matchedAreas.push(area);
    }
  }
  if (matchedAreas.length === 1) {
    return matchedAreas[0];
  }
  if (matchedAreas.length > 1) {
    const byIdAmong = categoryMapping.postAreaById[Number(wpPostId)];
    if (byIdAmong && matchedAreas.includes(byIdAmong)) {
      return byIdAmong;
    }
    return matchedAreas[0];
  }

  // b) Mapa fixo por ID
  const byId = categoryMapping.postAreaById[Number(wpPostId)];
  if (byId) {
    return byId;
  }

  // c) Categorias antigas
  for (const slug of slugs) {
    if (categoryMapping.legacyCategoryToArea[slug]) {
      return categoryMapping.legacyCategoryToArea[slug];
    }
  }

  return categoryMapping.defaultArea;
}

/**
 * Retorna o rótulo de exibição para uma área.
 */
function getAreaLabel(areaSlug) {
  return categoryMapping.areaLabels[areaSlug] || areaSlug;
}

/**
 * Retorna a descrição de uma área.
 */
function getAreaDescription(areaSlug) {
  return categoryMapping.areaDescriptions[areaSlug] || `Tutoriais e guias de ${getAreaLabel(areaSlug)}`;
}

/**
 * Retorna a ordem das áreas para a sidebar.
 */
function getAreaOrder() {
  return categoryMapping.areaOrder;
}

module.exports = {
  categoryMapping,
  getAreaForPost,
  getAreaLabel,
  getAreaDescription,
  getAreaOrder,
  // Nomes antigos mantidos como apelidos
  getSystemForPost: (wpPostId, _title, categories = []) => getAreaForPost(wpPostId, categories),
  getSystemLabel: getAreaLabel,
  getSystemOrder: getAreaOrder,
};
