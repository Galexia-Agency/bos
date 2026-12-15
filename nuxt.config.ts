const fonts = 'https://fonts.googleapis.com/css2?family=Assistant:wght@300;400&family=Montserrat:ital,wght@0,600;0,700;1,600;1,700&family=Open+Sans:ital,wght@0,400;0,600;1,400;1,600&display=swap'
const icon = (size: number) => ({ rel: 'apple-touch-icon', sizes: `${size}x${size}`, href: `/apple-touch-icon-${size}x${size}.png` })

export default defineNuxtConfig({
  compatibilityDate: '2026-12-14',
  // BOS is a private single-page app behind Cloudflare Access: nothing to server-render.
  ssr: false,
  devtools: { enabled: false },
  modules: ['@pinia/nuxt'],
  // Components are named after their file, not their folder (home/ToDoLists is <ToDoLists>).
  components: [{ path: '~/components', pathPrefix: false }],
  // Bulma 1 follows the system's dark mode. BOS is designed light, so use the build without it.
  css: ['bulma/css/versions/bulma-no-dark-mode.min.css', '~/assets/css/transition.css'],
  app: {
    pageTransition: { name: 'page', mode: 'out-in' },
    head: {
      titleTemplate: title => title ? `${title} | Galexia Creative Agency BOS` : 'Galexia Creative Agency BOS',
      htmlAttrs: { lang: 'en-GB' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'theme-color', content: '#1a237e' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-title', content: 'BOS' }
      ],
      link: [
        // Behind Access the manifest needs the login cookie, which browsers only send when asked.
        { rel: 'manifest', href: '/manifest.webmanifest', crossorigin: 'use-credentials' },
        icon(60), icon(76), icon(120), icon(152), icon(180),
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
        { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' },
        { rel: 'mask-icon', href: '/safari-pinned-tab.svg', color: '#534bae' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'stylesheet', href: fonts }
      ]
    }
  },
  nitro: {
    preset: 'cloudflare_module',
    cloudflare: { nodeCompat: true }
  },
  typescript: { strict: true }
})
