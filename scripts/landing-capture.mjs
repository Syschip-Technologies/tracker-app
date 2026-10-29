#!/usr/bin/env node
// Landing/demo captures of the seeded demo accounts (T0044; docs/landing-strategy.md "Proof").
// Desktop captures are real web UI and may ship; phone captures (?mobileShell=1) are rehearsals for the
// TestFlight shot list only. Run on the capture day (the app's "today" follows the account time zone),
// after `scripts/demo-seed.mjs` has finished, so the daily resurfacing card is chosen from complete data.
//
//   node scripts/landing-capture.mjs --account archive [--only story,today] [--clip] [--encode]
//
// Raw PNG/WebM go to _ops/artifacts/t0044/captures/<date>/<account>/ (outside the repo). --encode writes web
// assets (AVIF + WebP stills, MP4 + WebM clip with poster) to public/landing/ from that account's desktop captures.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'

const ROOT = resolve(import.meta.dirname, '..')
const OPS = resolve(ROOT, '../../_ops')
const { values: args } = parseArgs({
  options: {
    account: { type: 'string', default: 'archive' },
    'base-url': { type: 'string', default: 'http://127.0.0.1:3102' },
    only: { type: 'string' },
    clip: { type: 'boolean', default: false },
    encode: { type: 'boolean', default: false }
  }
})

// Each shot: route, what must be on screen before capturing, optional scroll target.
const SHOTS = {
  story: { path: '/app/story', ready: 'main' },
  today: { path: '/app', ready: 'main' },
  journal: { path: '/app/journal', ready: 'main' }
}
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, query: '?mobileShell=1' }
}

const accountsFile = join(OPS, 'demo/accounts.json')
if (!existsSync(accountsFile)) throw new Error(`Missing ${accountsFile}; create the demo accounts first (see scripts/demo-seed.mjs).`)
const accounts = JSON.parse(readFileSync(accountsFile, 'utf8'))
const account = accounts[args.account]
if (!account?.email || !account?.password) throw new Error(`No credentials for "${args.account}" in _ops/demo/accounts.json`)
const day = new Date().toISOString().slice(0, 10)
const outDir = join(OPS, 'artifacts/t0044/captures', day, args.account)
mkdirSync(outDir, { recursive: true })
const names = args.only ? args.only.split(',') : Object.keys(SHOTS)

async function signedInContext(browser, preset, extra = {}) {
  const { query, ...options } = preset
  const context = await browser.newContext({ ...options, colorScheme: 'dark', timezoneId: 'Europe/London', ...extra })
  const page = await context.newPage()
  const openedAt = Date.now() // a recorded video starts with the page
  await page.goto(`${args['base-url']}/login`, { waitUntil: 'networkidle' })
  await page.locator('input[name="email"]').first().fill(account.email)
  await page.locator('input[name="password"]').first().fill(account.password)
  await page.locator('button[type="submit"]').first().click()
  await page.waitForURL(/\/app(\/|$|\?)/, { timeout: 30_000 })
  return { context, page, openedAt, query: query ?? '' }
}

async function settle(page, selector) {
  await page.locator(selector).first().waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(800)
}

const browser = await chromium.launch()
try {
  for (const [kind, preset] of Object.entries(VIEWPORTS)) {
    const { context, page, query } = await signedInContext(browser, preset)
    for (const name of names) {
      const shot = SHOTS[name]
      if (!shot) throw new Error(`Unknown shot "${name}"`)
      await page.goto(`${args['base-url']}${shot.path}${query}`, { waitUntil: 'networkidle' })
      await settle(page, shot.ready)
      await page.screenshot({ path: join(outDir, `${name}-${kind}.png`) })
      console.log(`captured ${name}-${kind}`)
    }
    await context.close()
  }

  if (args.clip) {
    // Slow scroll through the timeline, recorded at 1440x900 (encoded down to 1280 wide).
    const { context, page, openedAt } = await signedInContext(browser, VIEWPORTS.desktop, {
      deviceScaleFactor: 1,
      recordVideo: { dir: outDir, size: { width: 1440, height: 900 } }
    })
    await page.goto(`${args['base-url']}/app/story`, { waitUntil: 'networkidle' })
    await settle(page, 'main')
    // Seconds of sign-in and loading before the settled timeline; encode trims exactly this much.
    const startSeconds = (Date.now() - openedAt) / 1000
    for (let step = 0; step < 48; step += 1) {
      await page.mouse.wheel(0, 22)
      await page.waitForTimeout(220)
    }
    await page.waitForTimeout(1200)
    const video = page.video()
    await context.close()
    const recorded = await video.path()
    renameSync(recorded, join(outDir, 'timeline-clip.webm'))
    writeFileSync(join(outDir, 'timeline-clip.json'), JSON.stringify({ startSeconds }))
    console.log(`recorded timeline-clip.webm (timeline settled at ${startSeconds.toFixed(1)} s; trimmed on encode)`)
  }
} finally {
  await browser.close()
}

if (args.encode) {
  const pub = join(ROOT, 'public/landing')
  mkdirSync(pub, { recursive: true })
  const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' })
  for (const file of readdirSync(outDir).filter(f => f.endsWith('-desktop.png'))) {
    const base = join(pub, file.replace('.png', ''))
    ff('-i', join(outDir, file), '-vf', 'scale=1440:-2', '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '32', `${base}.avif`)
    ff('-i', join(outDir, file), '-vf', 'scale=1440:-2', '-c:v', 'libwebp', '-quality', '80', `${base}.webp`)
  }
  const clip = join(outDir, 'timeline-clip.webm')
  if (existsSync(clip)) {
    // Skip the recorded sign-in and loading; no audio; poster from the first kept frame.
    const start = String(JSON.parse(readFileSync(join(outDir, 'timeline-clip.json'), 'utf8')).startSeconds)
    const trim = ['-ss', start, '-i', clip, '-an', '-vf', 'scale=1280:-2']
    ff(...trim, '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(pub, 'timeline-clip.mp4'))
    ff(...trim, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '40', join(pub, 'timeline-clip.webm'))
    ff('-ss', start, '-i', clip, '-frames:v', '1', '-vf', 'scale=1280:-2', '-c:v', 'libwebp', '-quality', '78', join(pub, 'timeline-clip-poster.webp'))
  }
  console.log(`encoded ${args.account} web assets into public/landing/`)
}
