import { defineConfig } from 'vitepress'

const REPO = 'https://github.com/joshsegatt/FramesUI'
/** Endereço no ar. Mudar de domínio é trocar esta linha (e os links do README). */
const SITE = 'https://joshsegatt.github.io/FramesUI/'
const base = new URL(SITE).pathname
const ABOUT = 'AI images and video on your own computer. No cloud, no subscription: your graphics card does the work.'

export default defineConfig({
  base,
  lang: 'en',
  title: 'FramesUI',
  description: ABOUT,
  appearance: 'force-dark',
  cleanUrls: true,
  lastUpdated: true,
  sitemap: { hostname: SITE },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['link', { rel: 'apple-touch-icon', href: `${base}icon.png` }],
    ['meta', { name: 'theme-color', content: '#0a0a0c' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'FramesUI' }],
    ['meta', { property: 'og:image', content: `${SITE}media/en/home.jpg` }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ],
  transformPageData(page) {
    page.frontmatter.head ??= []
    page.frontmatter.head.push(
      ['meta', { property: 'og:title', content: page.title && page.title !== 'FramesUI' ? `${page.title} · FramesUI` : 'FramesUI' }],
      ['meta', { property: 'og:description', content: page.description || ABOUT }],
      ['link', { rel: 'canonical', href: `${SITE}${page.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')}` }],
    )
  },
  themeConfig: {
    logo: '/logo.svg',
    search: { provider: 'local' },
    nav: [
      { text: 'Docs', link: '/guide/install', activeMatch: '/guide/' },
      { text: 'Help', link: '/guide/troubleshooting' },
      { text: 'Download', link: `${REPO}/releases/latest/download/FramesUI-Setup.exe` },
    ],
    sidebar: [
      {
        text: 'Get started',
        items: [
          { text: 'Install', link: '/guide/install' },
          { text: 'Your first image', link: '/guide/first-image' },
          { text: 'Your first video', link: '/guide/first-video' },
          { text: 'What runs on your card', link: '/guide/your-card' },
          { text: 'On an AMD card', link: '/guide/amd' },
          { text: 'FramesUI and ComfyUI', link: '/guide/framesui-and-comfyui' },
        ],
      },
      {
        text: 'Create',
        items: [
          { text: 'Agent', link: '/guide/agent' },
          { text: 'Carousel', link: '/guide/carousel' },
          { text: 'Director', link: '/guide/director' },
          { text: 'Write a good prompt', link: '/guide/prompts' },
          { text: 'Styles and settings', link: '/guide/styles' },
          { text: 'Compare models', link: '/guide/compare' },
          { text: 'References', link: '/guide/references' },
          { text: 'Guide from a photo', link: '/guide/guide-photo' },
          { text: 'Edit', link: '/guide/edit' },
          { text: 'Upscale', link: '/guide/upscale' },
          { text: 'Remove background', link: '/guide/remove-background' },
          { text: 'Batch', link: '/guide/batch' },
          { text: 'Paid models', link: '/guide/paid-models' },
          { text: 'Sound', link: '/guide/sound' },
          { text: 'Expand', link: '/guide/expand' },
          { text: 'Relight', link: '/guide/relight' },
          { text: 'Video', link: '/guide/video' },
        ],
      },
      {
        text: 'Workflows',
        items: [
          { text: 'Templates', link: '/guide/templates' },
          { text: 'Node editor', link: '/guide/node-editor' },
          { text: 'Open a ComfyUI workflow', link: '/guide/comfyui-workflows' },
        ],
      },
      {
        text: 'Manage',
        items: [
          { text: 'Models', link: '/guide/models' },
          { text: 'Extensions', link: '/guide/extensions' },
          { text: 'Outside agents (MCP)', link: '/guide/agents' },
          { text: 'Command line (CLI)', link: '/guide/cli' },
          { text: 'Updates and your data', link: '/guide/data' },
          { text: 'Frames Engine', link: '/guide/frames-engine' },
        ],
      },
      {
        text: 'Help',
        items: [
          { text: 'Troubleshooting', link: '/guide/troubleshooting' },
          { text: 'Measured, not promised', link: '/guide/measured' },
        ],
      },
    ],
    outline: [2, 3],
    socialLinks: [{ icon: 'github', link: REPO }],
    editLink: { pattern: `${REPO}/edit/main/site/:path`, text: 'Suggest a change to this page' },
    footer: { message: 'Free software under the GPL-3.0. The engine is Frames Engine, a fork of ComfyUI.' },
  },
})
