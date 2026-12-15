// Shared plumbing for the migration CLIs: run Wrangler against a D1 target, export a copy, execute SQL.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

export type Target = 'local' | 'staging' | 'production'
export const targets = ['local', 'staging', 'production']

export function d1(target: Target) {
  function wrangler(...args: string[]) {
    const config = target === 'local' ? ['--config', 'wrangler.jsonc', '--local'] : ['--config', `wrangler.${target}.jsonc`, '--remote']
    try {
      return execFileSync(process.execPath, ['node_modules/wrangler/wrangler-dist/cli.js', 'd1', args[0]!, 'DB', ...config, ...args.slice(1)], {
        maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' }
      }).toString()
    } catch (error) {
      const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? ''
      const reason = stderr.match(/(?:no such table|UNIQUE constraint failed|FOREIGN KEY constraint failed|not authorized|SQLITE_[A-Z_]+|statement too long|unauthorized)/i)
      throw new Error(`Wrangler ${args[0]} failed: ${reason?.[0] ?? 'check the private Wrangler log'}`, { cause: error })
    }
  }

  /** The whole database as an in-memory SQLite copy. Nothing is written back. */
  function exportCopy() {
    mkdirSync('.private', { recursive: true })
    const file = `.private/${crypto.randomUUID()}.sql`
    wrangler('export', '--output', file)
    try {
      const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false })
      db.exec(readFileSync(file, 'utf8'))

      return db
    } finally {
      unlinkSync(file)
    }
  }

  function execute(statements: string[]) {
    mkdirSync('.private', { recursive: true })
    const file = `.private/${crypto.randomUUID()}.sql`
    writeFileSync(file, statements.join('\n'), { flag: 'wx' })
    try {
      wrangler('execute', '--file', file, '--yes')
    } finally {
      unlinkSync(file)
    }
  }

  return { wrangler, exportCopy, execute }
}
