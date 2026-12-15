// Type-checks the Vue app. Nuxt's typed $fetch routes pull server files into this program, where the Cloudflare
// types are not loaded. Those files are checked properly by `tsc -p tsconfig.json`, so only app and shared errors count here.
import { spawnSync } from 'node:child_process'

const result = spawnSync(process.execPath, ['node_modules/vue-tsc/bin/vue-tsc.js', '--noEmit', '-p', '.nuxt/tsconfig.app.json'], { encoding: 'utf8' })
const errors = `${result.stdout}\n${result.stderr}`.split('\n').filter(line => /^(app|shared)\/.*error TS/.test(line))
if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
if (result.error) throw result.error
console.info('App types OK')
