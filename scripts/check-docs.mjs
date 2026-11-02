#!/usr/bin/env node
// Structural checks for agent docs (warnings only; see docs/README.md "Writing rules"):
// every docs/ file is indexed, local Markdown links resolve, `Owners:` paths exist,
// and live docs stay under the word cap. Prints nothing when clean.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const WORD_CAP = 2000
const HUMAN_WORD_CAP = 120
const warnings = []
const walk = dir => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})
const docs = walk(join(root, 'docs')).filter(path => /\.(md|json)$/.test(path))
const markdown = [...docs.filter(path => path.endsWith('.md')),
  ...['AGENTS.override.md', 'CLAUDE.md', 'HUMAN_GUIDE.md', 'README.md', 'tickets/README.md'].map(f => join(root, f)).filter(existsSync)]
const index = readFileSync(join(root, 'docs/README.md'), 'utf8')

for (const path of docs) {
  const rel = relative(join(root, 'docs'), path)
  if (rel === 'README.md' || rel.endsWith('.json')) continue
  if (!index.includes(`(${rel})`)) warnings.push(`docs/${rel}: not listed in docs/README.md`)
}
for (const path of markdown) {
  const text = readFileSync(path, 'utf8')
  const rel = relative(root, path)
  for (const [, target] of text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
    if (/^[a-z]+:/i.test(target)) continue
    if (!existsSync(resolve(dirname(path), target))) warnings.push(`${rel}: broken link ${target}`)
  }
  const owners = text.match(/Owners?:([^\n]*)/)?.[1] ?? ''
  for (const [, ref] of owners.matchAll(/`([\w./-]+\/[\w.-]+\.\w+)`/g)) {
    // DESIGN.md names components relative to app/components.
    if (![root, join(root, 'app/components')].some(base => existsSync(join(base, ref)))) warnings.push(`${rel}: owner path ${ref} does not exist`)
  }
  if (rel.startsWith('docs/') && !rel.startsWith('docs/archive/')) {
    const words = text.split(/\s+/).filter(Boolean).length
    // Human docs (docs/H_*.md) stay short enough to read in a minute.
    const cap = basename(rel).startsWith('H_') ? HUMAN_WORD_CAP : WORD_CAP
    if (words > cap) warnings.push(`${rel}: ${words} words (cap ${cap}); trim or split`)
  }
}
for (const warning of warnings) console.log(`WARN docs: ${warning}`)
