// Validates README.md relative links against the committed tree and checks
// that in-page anchors resolve to headings. Usage: node scripts/check-readme-links.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const md = readFileSync('README.md', 'utf8')

const headings = [...md.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) =>
  m[1]
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
)
const anchors = [...md.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1])
const badAnchors = anchors.filter((a) => !headings.includes(a))

const links = [...md.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1])
const relFiles = links.filter((l) => !/^https?:|^#|^mailto:/.test(l))
const missing = []
for (const link of relFiles) {
  const path = link.split('#')[0]
  try {
    execFileSync('git', ['cat-file', '-e', `HEAD:${path}`], { stdio: 'ignore' })
  } catch {
    missing.push(path)
  }
}

console.log(`relative links: ${relFiles.length}, missing: ${missing.length}`)
if (missing.length) console.log('MISSING:', missing.join(', '))
console.log(`anchors: ${anchors.length}, unresolved: ${badAnchors.length}`)
if (badAnchors.length) console.log('UNRESOLVED:', badAnchors.join(', '))
process.exit(missing.length || badAnchors.length ? 1 : 0)
