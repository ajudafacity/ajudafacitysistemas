// @ts-check
// `@type` JSDoc annotations allow editor autocompletion and type checking
// (when paired with `@ts-check`).
// There are various equivalent ways to declare your Docusaurus config.
// See: https://docusaurus.io/docs/api/docusaurus-config

import {themes as prismThemes} from 'prism-react-renderer';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'Ajuda Facity Sistemas',
  tagline: 'Ajuda Facity Sistemas',
  favicon: 'img/favicon.ico',

  // Set the production url of your site here
  //url: 'https://ajudafacity.github.io',
  url: 'https://manual.facitydelivery.com',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'ajudafacity', // Usually your GitHub org/user name.
  projectName: 'ajudafacitysistemas', // Usually your repo name.

  onBrokenLinks: 'warn',
  onBrokenMarkdownLinks: 'warn',
  trailingSlash: false,                 // Remove a barra no final das URLs
  deploymentBranch: 'gh-pages',         // Branch usada para deploy

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'pt-BR',
    locales: ['pt-BR'],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: './sidebars.js',
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          // editUrl:
          //   'https://github.com/ajudafacity/ajudafacitysistemas/edit/main/',
        },
        blog: false, // Blog desativado - este é um espelho do manual WordPress
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],
  plugins: [
    // Plugin FlexSearch customizado - Normalização nativa + Fuzzy Search
    require.resolve('./src/plugins/flexsearch-plugin/index.js'),
    // Client-side para busca FlexSearch
    function(context, options) {
      return {
        name: 'flexsearch-client',
        getClientModules() {
          return [
            require.resolve('./src/client-modules/flexsearch-client.js'),
          ];
        },
      };
    },
    // Plugin de redirecionamentos para URLs antigas
    // Resolve destinos dinamicamente baseado no estado atual de docs/
    // - Se artigo mudou de seção: aponta para nova localização
    // - Se artigo foi removido: aponta para /docs/intro (fallback)
    // Funciona em qualquer hosting estático (GitHub Pages, etc)
    [
      '@docusaurus/plugin-client-redirects',
      {
        // Resolve redirecionamentos em tempo de build, não de arquivos estáticos
        redirects: require('./scripts/resolve-redirects.js').resolveRedirects(),
        createRedirects(existingPath) {
          return undefined;
        },
      },
    ],
  ],
  // themes: [
  //   ['@docusaurus/theme-classic', {customCss: [require.resolve('./src/css/custom.css')]}],
  //   '@easyops-cn/docusaurus-search-local',
  // ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      // Replace with your project's social card
      image: 'img/facity-social-card.jpg',
      navbar: {
        //title: 'Ajuda Facity Sistemas',
        logo: {
          alt: 'Ajuda Facity Sistemas',
          src: 'img/logo.svg',
          srcDark: 'img/logowhite.svg', // Logo para o modo escuro
        },
        items: [
          // {
          //   type: 'docSidebar',
          //   sidebarId: 'tutorialSidebar',
          //   position: 'left',
          //   label: 'Tutorial',
          // },
          // {to: '/blog', label: 'Blog', position: 'left'},
          // {
          //   href: 'https://github.com/facebook/docusaurus',
          //   label: 'GitHub',
          //   position: 'right',
          // },
          {
            type: 'search',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Manual',
            items: [
              {
                label: 'Início',
                to: '/docs/intro',
              },
              {
                label: 'Manual oficial (WordPress)',
                href: 'https://manual.facity.com.br',
              },
            ],
          },
          {
            title: 'Sistemas',
            items: [
              {
                label: 'Painel administrativo',
                to: '/docs/category/painel-administrativo',
              },
              {
                label: 'Facity POS',
                to: '/docs/category/facity-pos',
              },
              {
                label: 'App Garçom',
                to: '/docs/category/app-garcom',
              },
              {
                label: 'Link de Delivery',
                to: '/docs/category/link-de-delivery',
              },
            ],
          },
          {
            title: 'Facity',
            items: [
              {
                label: 'Site oficial',
                href: 'https://www.facity.com.br',
              },
              {
                label: 'Instagram',
                href: 'https://www.instagram.com/facitysistemas/',
              },
              {
                label: 'WhatsApp Suporte',
                href: 'https://wa.me/5541996076903',
              },
            ],
          },
        ],
        copyright: `© ${new Date().getFullYear()} Facity Sistemas. Espelho automático do <a href="https://manual.facity.com.br" target="_blank" rel="noopener">Manual Facity</a>.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
    }),
};

export default config;
