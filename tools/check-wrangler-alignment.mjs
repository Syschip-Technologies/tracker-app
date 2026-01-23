#!/usr/bin/env node
/**
 * Ensures `wrangler.jsonc` (prod) and `wrangler.staging.jsonc` (preview) stay structurally aligned.
 *
 * Allowed differences (env-specific):
 * - top-level `name`
 * - D1: `database_id`, `database_name`
 * - KV: `id`
 * - R2: `bucket_name`
 *
 * Usage:
 *   node tools/check-wrangler-alignment.mjs
 *   node tools/check-wrangler-alignment.mjs path/to/wrangler.jsonc path/to/wrangler.staging.jsonc
 */

import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'

const DEFAULT_A = 'wrangler.jsonc'
const DEFAULT_B = 'wrangler.staging.jsonc'

const argv = process.argv.slice(2).filter(Boolean)

const flagIdx = argv.findIndex((x) => x === '--compare-branches')
const compareBranches =
  flagIdx !== -1
    ? { a: argv[flagIdx + 1] ?? null, b: argv[flagIdx + 2] ?? null }
    : null

const positional = argv.filter((x, i) => !(flagIdx !== -1 && i >= flagIdx && i <= flagIdx + 2))

const fileA = positional[0] ?? DEFAULT_A
const fileB = positional[1] ?? DEFAULT_B

function readText(file) {
  return fs.readFileSync(path.resolve(process.cwd(), file), 'utf8')
}

function readGitFile(ref, file) {
  try {
    return execSync(`git show ${ref}:${file}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`Failed to read ${file} from git ref ${ref}: ${msg}`)
  }
}

// JSONC stripper that respects strings (enough for wrangler.jsonc usage).
function stripJsonc(input) {
  let out = ''
  let i = 0
  let inString = false
  let quote = '"'
  let escaped = false

  while (i < input.length) {
    const ch = input[i]
    const next = input[i + 1]

    if (inString) {
      out += ch
      if (escaped) {
        escaped = false
      } else if (ch === '\\\\') {
        escaped = true
      } else if (ch === quote) {
        inString = false
      }
      i += 1
      continue
    }

    if (ch === '"' || ch === "'") {
      inString = true
      quote = ch
      out += ch
      i += 1
      continue
    }

    // line comment
    if (ch === '/' && next === '/') {
      i += 2
      while (i < input.length && input[i] !== '\n') i += 1
      continue
    }

    // block comment
    if (ch === '/' && next === '*') {
      i += 2
      while (i < input.length) {
        if (input[i] === '*' && input[i + 1] === '/') {
          i += 2
          break
        }
        i += 1
      }
      continue
    }

    out += ch
    i += 1
  }

  return out
}

function parseJsonc(text, label) {
  try {
    return JSON.parse(stripJsonc(text))
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`Failed to parse ${label} as JSONC: ${msg}`)
  }
}

const IGNORED_LEAF_KEYS = new Set(['name', 'database_id', 'database_name', 'id', 'bucket_name'])

function normalize(value) {
  if (Array.isArray(value)) {
    const normalized = value.map(normalize)
    // For wrangler bindings arrays, keep deterministic ordering by binding if present.
    if (normalized.every((x) => x && typeof x === 'object' && 'binding' in x)) {
      normalized.sort((a, b) => String(a.binding).localeCompare(String(b.binding)))
    }
    return normalized
  }

  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([k]) => !IGNORED_LEAF_KEYS.has(k))
      .map(([k, v]) => [k, normalize(v)])
      .sort(([a], [b]) => a.localeCompare(b))
    return Object.fromEntries(entries)
  }

  return value
}

function diff(a, b, basePath = '') {
  if (Object.is(a, b)) return []

  const pathLabel = basePath || '(root)'
  const diffs = []

  const aIsArr = Array.isArray(a)
  const bIsArr = Array.isArray(b)
  if (aIsArr || bIsArr) {
    if (!aIsArr || !bIsArr) {
      diffs.push({ path: pathLabel, a, b })
      return diffs
    }
    const max = Math.max(a.length, b.length)
    for (let i = 0; i < max; i++) {
      diffs.push(...diff(a[i], b[i], `${basePath}[${i}]`))
    }
    return diffs
  }

  const aIsObj = a && typeof a === 'object'
  const bIsObj = b && typeof b === 'object'
  if (aIsObj || bIsObj) {
    if (!aIsObj || !bIsObj) {
      diffs.push({ path: pathLabel, a, b })
      return diffs
    }
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const key of Array.from(keys).sort()) {
      diffs.push(...diff(a[key], b[key], basePath ? `${basePath}.${key}` : key))
    }
    return diffs
  }

  diffs.push({ path: pathLabel, a, b })
  return diffs
}

function assertAligned(labelA, jsoncA, labelB, jsoncB) {
  const rawA = parseJsonc(jsoncA, labelA)
  const rawB = parseJsonc(jsoncB, labelB)
  const normA = normalize(rawA)
  const normB = normalize(rawB)

  const diffs = diff(normA, normB)
  if (diffs.length === 0) {
    // eslint-disable-next-line no-console
    console.log(`OK: ${labelA} and ${labelB} are aligned (env-specific fields ignored).`)
    return true
  }

  // eslint-disable-next-line no-console
  console.error(`FAIL: ${labelA} and ${labelB} differ (env-specific fields ignored).`)
  for (const d of diffs.slice(0, 50)) {
    // eslint-disable-next-line no-console
    console.error(`- ${d.path}: ${JSON.stringify(d.a)} != ${JSON.stringify(d.b)}`)
  }
  if (diffs.length > 50) {
    // eslint-disable-next-line no-console
    console.error(`…and ${diffs.length - 50} more`)
  }
  return false
}

if (compareBranches) {
  if (!compareBranches.a || !compareBranches.b) {
    // eslint-disable-next-line no-console
    console.error('Usage: node tools/check-wrangler-alignment.mjs --compare-branches <refA> <refB>')
    process.exit(2)
  }

  const okProd = assertAligned(
    `${compareBranches.a}:${DEFAULT_A}`,
    readGitFile(compareBranches.a, DEFAULT_A),
    `${compareBranches.b}:${DEFAULT_A}`,
    readGitFile(compareBranches.b, DEFAULT_A)
  )
  const okPreview = assertAligned(
    `${compareBranches.a}:${DEFAULT_B}`,
    readGitFile(compareBranches.a, DEFAULT_B),
    `${compareBranches.b}:${DEFAULT_B}`,
    readGitFile(compareBranches.b, DEFAULT_B)
  )

  process.exit(okProd && okPreview ? 0 : 1)
}

const ok = assertAligned(fileA, readText(fileA), fileB, readText(fileB))
process.exit(ok ? 0 : 1)
