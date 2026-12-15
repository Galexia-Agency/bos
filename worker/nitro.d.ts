// The compiled Nitro server. It only exists after `nuxt build`.
declare module '*/.output/server/index.mjs' {
  const handler: Required<Pick<ExportedHandler<unknown>, 'fetch' | 'scheduled'>> & ExportedHandler<unknown>
  export default handler
}
