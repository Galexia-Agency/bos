// Copy Cloudinary pictures into Cloudflare Images.
//   tsx scripts/migration/images-cli.ts copy local|staging|production [--apply]
// Without --apply only the pictures are counted. With --apply set CLOUDFLARE_API_TOKEN (Images: Edit) and CLOUDFLARE_ACCOUNT_ID.
// It is safe to run again: pictures that were already copied are reused, and failed ones are reported and retried.
import { copyAll, cloudinaryUrls, type CardText } from './images'
import { d1, targets, type Target } from './d1'

const [operation, target, ...flags] = process.argv.slice(2)
const apply = flags.includes('--apply')
if (operation !== 'copy' || !targets.includes(target ?? '')) throw new Error('Usage: copy local|staging|production [--apply]')

async function run() {
  if (apply && target === 'production' && process.env.BOS_FROZEN !== 'yes') throw new Error('Production write freeze required: set BOS_FROZEN=yes after pausing writes')
  const { exportCopy, execute } = d1(target as Target)
  const db = exportCopy()
  const cards = db.prepare('SELECT id, description FROM cards WHERE description LIKE \'%res.cloudinary.com%\'').all() as unknown as CardText[]
  const already = new Map((db.prepare('SELECT source_url, id FROM images WHERE source_url IS NOT NULL').all() as { source_url: string, id: string }[]).map(row => [row.source_url, row.id]))
  const urls = cloudinaryUrls(cards)
  console.info({ cardsWithCloudinary: cards.length, pictures: urls.length, alreadyCopied: urls.filter(url => already.has(url)).length })
  if (!apply) return console.info('Dry run: nothing downloaded or written. Add --apply to copy.')
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: accountId } = process.env
  if (!token || !accountId) throw new Error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID')
  const result = await copyAll(cards, already, { fetch, accountId, token })
  if (result.statements.length) execute(result.statements)
  console.info({ copied: result.mapping.size - already.size, failed: result.failed.length })
  for (const failure of result.failed) console.error('Not copied:', failure.url, failure.reason)
  if (result.failed.length) process.exitCode = 1
}

run().catch(error => {
  console.error('Stopped:', error instanceof Error ? error.message.split('\n')[0]?.slice(0, 300) : 'unknown failure')
  process.exitCode = 1
})
