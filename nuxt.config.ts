export default defineNuxtConfig({
  compatibilityDate: '2026-12-14',
  devtools: { enabled: false },
  nitro: {
    preset: 'cloudflare_module',
    cloudflare: { nodeCompat: true }
  },
  typescript: { strict: true }
})
