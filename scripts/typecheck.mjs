#!/usr/bin/env node
// Typecheck used by `pnpm typecheck` and scripts/gate.
// - Fresh types: Nuxt types are regenerated into an isolated build dir (see nuxt.config.ts),
//   so a running dev server's .nuxt is never touched. tsconfig.json reads ./.nuxt, which may be stale, so the
//   checked configs are derived from it with `extends` pointed at the fresh types.
// - Coverage: two programs. Nuxt's app config leaves server entry files (request middleware, Nitro plugins,
//   server/error.ts) unchecked unless something imports them; its server config covers them.
// - Speed: incremental build info under .cache/typecheck keeps warm runs fast; the two programs run in parallel.
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import ts from 'typescript'

const root = resolve(import.meta.dirname, '..')
const workspace = resolve(root, process.env.NUXT_WORKSPACE_DIR || '.cache/nuxt-workspace')
const buildDir = join(workspace, '.nuxt')
// Cold runs (no build info) can exceed V8's default heap; a caller's explicit heap size wins.
const nodeOptions = process.env.NODE_OPTIONS || ''
const env = {
  ...process.env,
  NUXT_WORKSPACE_DIR: workspace,
  NUXT_TYPECHECK_BUILD_DIR: buildDir,
  NODE_OPTIONS: nodeOptions.includes('--max-old-space-size') ? nodeOptions : `${nodeOptions} --max-old-space-size=4096`.trim()
}
const outDir = join(root, '.cache/typecheck')
mkdirSync(join(workspace, 'node_modules'), { recursive: true })
mkdirSync(outDir, { recursive: true })

const prepare = spawnSync(process.execPath, [join(root, 'node_modules/nuxt/bin/nuxt.mjs'), 'prepare'], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] })
if (prepare.status !== 0) process.exit(prepare.status ?? 1)

const parsed = ts.parseConfigFileTextToJson('tsconfig.json', readFileSync(join(root, 'tsconfig.json'), 'utf8'))
if (parsed.error) throw new Error(ts.flattenDiagnosticMessageText(parsed.error.messageText, '\n'))
const { compilerOptions = {}, vueCompilerOptions = {} } = parsed.config
const globalTypesPath = vueCompilerOptions.globalTypesPath && resolve(root, vueCompilerOptions.globalTypesPath)

const check = (name, base) => {
  const file = join(outDir, `tsconfig.${name}.json`)
  writeFileSync(file, `${JSON.stringify({
    extends: join(buildDir, base),
    compilerOptions: { ...compilerOptions, incremental: true, tsBuildInfoFile: join(outDir, `${name}.tsbuildinfo`) },
    vueCompilerOptions: { ...vueCompilerOptions, ...(globalTypesPath ? { globalTypesPath } : {}) }
  }, null, 2)}\n`)
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(root, 'node_modules/vue-tsc/bin/vue-tsc.js'), '--noEmit', '-p', file], { cwd: root, env, stdio: 'inherit' })
    child.on('close', code => done(code ?? 1))
  })
}

const codes = await Promise.all([check('app', 'tsconfig.json'), check('server', 'tsconfig.server.json')])
process.exit(codes.some(Boolean) ? 1 : 0)
