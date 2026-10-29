<script setup lang="ts">
import { LEGAL_COMPANY } from '~/utils/legal'
import { LEGAL_DOCUMENTS } from '~/utils/legalDocuments'

// Dark only (owner, 2026-10-29): forcing the mode keeps html class, scrollbars and Nuxt UI parts dark too.
definePageMeta({ layout: false, ssr: true, colorMode: 'dark' })

const nativeUser = useSupabaseUser()
const nativeSession = useSupabaseSession()
const { ready: nativeAuthReady } = useAuthBootstrap()

const routeNativeLaunch = () => {
  if (!isCapacitorNativeRuntime() || !nativeAuthReady.value) {
    return
  }

  void navigateTo(nativeUser.value || nativeSession.value ? '/app' : '/native-launch', { replace: true })
}

watch([nativeAuthReady, nativeUser, nativeSession], routeNativeLaunch, { immediate: true })

// Matches TRIAL_DURATION_DAYS (T0051, lib/domain/billing.ts); import it once T0051 reaches this branch.
const TRIAL_DAYS = 7
const trialNote = `${TRIAL_DAYS} days of Pro free. No card needed.`
const siteDescription =
  'Your memories, photos, journal and habits, kept together in one private place, with the moments that matter arranged into a timeline of your life.'

useHead({
  title: 'All My Days — Your private life archive',
  meta: [
    { name: 'description', content: siteDescription },
    { property: 'og:title', content: 'All My Days — Keep your days. See your story.' },
    { property: 'og:description', content: siteDescription },
    { property: 'og:type', content: 'website' }
  ]
})

const isScrolled = ref(false)
// SSR content stays visible; reveal effects hide off-screen sections only once the observer is live.
const revealReady = ref(false)
const pageEl = ref<HTMLElement | null>(null)
const starsCanvas = ref<HTMLCanvasElement | null>(null)

let revealObserver: IntersectionObserver | null = null
let starFrameId: number | null = null
let lastStarFrameTime = 0
let cleanupStarResize: (() => void) | null = null

const heroPreview = {
  src: '/landing/hero-app-preview.png',
  alt: 'My Story timeline in All My Days, with a graduation, a university phase and a trip',
  width: 1097,
  height: 946
} as const

const navLinks = [
  { label: 'Timeline', to: '#timeline' },
  { label: 'How it starts', to: '#start' },
  { label: 'Privacy', to: '#privacy' },
  { label: 'Pricing', to: '/pricing' }
]

// "One home" section: the same life as scattered fragments, then kept in order on a story spine.
// Photos are licensed demo images (design/landing/photos/manifest.json); text belongs to the fictional demo persona.
const rollPhotos = ['sunday-market', 'autumn-walk', 'sourdough', 'lisbon', 'kyoto', 'coast-move']
  .map(slot => `/landing/fragments/roll-${slot}.webp`)
const streakDays = [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]
// Chronological; each phase ribbon spans exactly the rows of its moments (grid rows, 1-based).
const spineMoments = [
  { title: 'First solo trip north', date: 'Jul 2014', photo: '/landing/fragments/highlands-trip.webp', toneClass: 'tone-blue' },
  { title: 'Graduation', date: 'Jul 2016', photo: '/landing/fragments/graduation.webp', toneClass: 'tone-blue' },
  { title: 'Keys to my first flat', date: 'Oct 2016', photo: '/landing/fragments/first-flat-keys.webp', toneClass: 'tone-amber' },
  { title: 'Pepper comes home', date: 'Aug 2023', photo: '/landing/fragments/pepper-arrives.webp', toneClass: 'tone-rose' },
  { title: 'Bonfire night with Sam', date: 'Nov 2025', photo: '/landing/fragments/fireworks.webp', toneClass: 'tone-rose' }
]
const spinePhases = [
  { label: 'University', toneClass: 'tone-blue', row: '1 / span 2' },
  { label: 'First job', toneClass: 'tone-amber', row: '3 / span 1' },
  { label: 'Home with Sam', toneClass: 'tone-rose', row: '4 / span 2' }
]

// The three demo moments (docs/landing-strategy.md): start, keep today, rediscover.
// `preview` labels the frame until the demo-account capture replaces it.
const moments = [
  {
    id: 'start',
    numeral: 'III',
    chapter: 'Begin',
    title: 'Start with',
    accent: 'a few memories.',
    desc:
      'Speak or type a few moments, big or small, and watch them take their place on your timeline. Review everything before it is added. Your first chapters, in one sitting.',
    preview: 'First timeline, from a few spoken memories'
  },
  {
    id: 'today',
    numeral: 'IV',
    chapter: 'Keep',
    title: 'Keep',
    accent: 'today.',
    desc:
      'A calm journal for the small things: a line, a photo, how the day felt. When a day deserves remembering, save it to your story.',
    preview: 'A journal day, saved to the story'
  },
  {
    id: 'rediscover',
    numeral: 'V',
    chapter: 'Rediscover',
    title: 'Rediscover',
    accent: 'what mattered.',
    desc:
      'On an ordinary day, a moment comes back: a year ago, six months ago, the day a chapter began. The longer you keep your days, the more they give back.',
    preview: 'A memory from a year ago, resurfaced'
  }
]

const faqs = [
  {
    q: `What happens after the ${TRIAL_DAYS}-day trial?`,
    a: 'Choose Pro to keep adding to your story. If you don\'t, nothing is deleted: your archive stays yours to view, search and export.'
  },
  {
    q: 'Do I need a card to start?',
    a: `No. The trial is ${TRIAL_DAYS} days of Pro with no card and no automatic charge.`
  },
  {
    q: 'Who can see my entries?',
    a: 'Only you. Your journal, photos and timeline are private to your account. We don\'t sell your data, show ads or train models on it.'
  },
  {
    q: 'Can I take my data with me?',
    a: 'Yes. Export your whole archive, photos and videos included, whenever you like, or delete your account.'
  },
  {
    q: 'Where can I use it?',
    // Update with the native store routing once the apps are live (T0044).
    a: 'On the web now. iPhone and Android apps are coming soon, with one archive that stays in sync across all of them.'
  }
]

const privacyGuarantees = [
  { title: 'Private by default', desc: 'Your journal, memories, habits and timeline are visible only to you.' },
  { title: 'No ads. No training.', desc: 'Your entries and photos are never sold, used for ads, or used to train models.' },
  { title: 'Protected media', desc: 'Photos and videos stay private. Access links are temporary, never public.' },
  { title: 'Yours to take', desc: 'Export your archive or delete your account whenever you choose.' },
  { title: 'Optional AI', desc: 'AI features are opt-in and only process what the feature needs.' }
]

type CanvasHeroStar = {
  baseX: number
  y: number
  radius: number
  speed: number
  opacity: number
  glow: number
  drift: number
  driftRate: number
  twinkleRate: number
  phase: number
}

let heroStarSeed = 230617
let canvasHeroStars: CanvasHeroStar[] = []

const seededRandom = () => {
  heroStarSeed = (heroStarSeed * 1664525 + 1013904223) >>> 0
  return heroStarSeed / 4294967296
}

const handleScroll = () => {
  isScrolled.value = window.scrollY > 12
}

const setupRevealObserver = () => {
  if (!pageEl.value || !('IntersectionObserver' in window)) return

  revealReady.value = true
  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('in')
        revealObserver?.unobserve(entry.target)
      })
    },
    { threshold: 0.07, rootMargin: '0px 0px -36px 0px' }
  )

  pageEl.value.querySelectorAll('.reveal').forEach((el) => revealObserver?.observe(el))
}

const stopHeroStarAnimation = () => {
  if (starFrameId !== null) {
    cancelAnimationFrame(starFrameId)
    starFrameId = null
  }
  lastStarFrameTime = 0
}

const makeCanvasHeroStar = (width: number, height: number, startBelow = false): CanvasHeroStar => {
  const depthRoll = seededRandom()
  const depth = depthRoll < 0.42 ? 0 : depthRoll < 0.78 ? 1 : 2

  return {
    baseX: seededRandom() * width,
    y: startBelow ? height + seededRandom() * height * 0.28 : seededRandom() * height,
    radius: depth === 0
      ? 0.75 + seededRandom() * 0.45
      : depth === 1
        ? 1 + seededRandom() * 0.7
        : 1.45 + seededRandom() * 1.1,
    speed: depth === 0
      ? 4 + seededRandom() * 2.2
      : depth === 1
        ? 6.2 + seededRandom() * 3.5
        : 9.2 + seededRandom() * 5.3,
    opacity: depth === 0
      ? 0.12 + seededRandom() * 0.14
      : depth === 1
        ? 0.24 + seededRandom() * 0.22
        : 0.4 + seededRandom() * 0.32,
    glow: depth === 0
      ? 2 + seededRandom() * 3
      : depth === 1
        ? 5 + seededRandom() * 7
        : 10 + seededRandom() * 14,
    drift: depth === 0
      ? 2 + seededRandom() * 3
      : depth === 1
        ? 4 + seededRandom() * 6
        : 7 + seededRandom() * 10,
    driftRate: 0.2 + seededRandom() * 0.45,
    twinkleRate: 0.7 + seededRandom() * 1.9,
    phase: seededRandom() * Math.PI * 2
  }
}

const resizeHeroStarCanvas = () => {
  const canvas = starsCanvas.value
  const context = canvas?.getContext('2d')
  if (!canvas || !context) return false

  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false

  const ratio = window.devicePixelRatio || 1
  canvas.width = Math.max(1, Math.floor(rect.width * ratio))
  canvas.height = Math.max(1, Math.floor(rect.height * ratio))
  context.setTransform(ratio, 0, 0, ratio, 0, 0)

  heroStarSeed = 230617
  canvasHeroStars = Array.from({ length: 96 }, () => makeCanvasHeroStar(rect.width, rect.height))
  return true
}

const paintHeroStarCanvas = (time: number, moveStars: boolean) => {
  const canvas = starsCanvas.value
  const context = canvas?.getContext('2d')
  if (!canvas || !context) return

  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  const deltaSeconds = lastStarFrameTime === 0 ? 0 : Math.min(0.05, (time - lastStarFrameTime) / 1000)
  context.clearRect(0, 0, rect.width, rect.height)

  canvasHeroStars.forEach((star, index) => {
    let drawableStar = star

    if (moveStars) {
      drawableStar.y -= drawableStar.speed * deltaSeconds
      if (drawableStar.y < -drawableStar.radius - drawableStar.glow) {
        drawableStar = makeCanvasHeroStar(rect.width, rect.height, true)
        canvasHeroStars[index] = drawableStar
      }
    }

    const glowWave = (Math.sin(time * 0.001 * drawableStar.twinkleRate + drawableStar.phase) + 1) / 2
    const x = drawableStar.baseX + Math.sin(time * 0.001 * drawableStar.driftRate + drawableStar.phase) * drawableStar.drift
    const opacity = drawableStar.opacity * (0.52 + glowWave * 0.58)
    const glow = drawableStar.glow * (0.55 + glowWave * 0.95)

    context.save()
    context.shadowBlur = glow
    context.shadowColor = `rgba(255,255,255,${Math.min(0.88, opacity + 0.22)})`
    context.fillStyle = `rgba(255,255,255,${Math.min(0.82, opacity)})`
    context.beginPath()
    context.arc(x, drawableStar.y, drawableStar.radius, 0, Math.PI * 2)
    context.fill()
    context.restore()
  })

  lastStarFrameTime = time
}

const stepHeroStars = (time: number) => {
  paintHeroStarCanvas(time, true)
  starFrameId = requestAnimationFrame(stepHeroStars)
}

const startHeroStarAnimation = () => {
  stopHeroStarAnimation()
  if (!resizeHeroStarCanvas()) return

  // The slow star drift runs even with prefers-reduced-motion (owner, 2026-10-29); reveal transitions still honour it.
  starFrameId = requestAnimationFrame(stepHeroStars)
}

onMounted(async () => {
  routeNativeLaunch()
  handleScroll()
  window.addEventListener('scroll', handleScroll, { passive: true })
  cleanupStarResize = () => window.removeEventListener('resize', startHeroStarAnimation)
  window.addEventListener('resize', startHeroStarAnimation, { passive: true })

  setupRevealObserver()

  await nextTick()
  startHeroStarAnimation()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  revealObserver?.disconnect()
  cleanupStarResize?.()
  stopHeroStarAnimation()
})
</script>

<template>
  <div ref="pageEl" class="landing-page" :class="{ 'reveal-ready': revealReady }">
    <nav class="nav" :class="{ scrolled: isScrolled }" aria-label="Primary">
      <NuxtLink to="/" class="brand" aria-label="All My Days home">
        <Logo class="brand-mark" />
        <BrandWordmark class="brand-word" />
      </NuxtLink>
      <div class="nav-links">
        <NuxtLink v-for="link in navLinks" :key="link.to" :to="link.to">{{ link.label }}</NuxtLink>
      </div>
      <div class="nav-actions">
        <NuxtLink to="/login" class="nav-signin">Sign in</NuxtLink>
        <NuxtLink to="/login?tab=signup" class="btn-solid btn-small">Start free trial</NuxtLink>
      </div>
    </nav>

    <main>
      <!-- Poster: promise first, then the product itself. -->
      <section class="hero tone-a">
        <canvas ref="starsCanvas" class="stars" aria-hidden="true" />
        <div class="hero-copy">
          <h1 class="hero-title reveal">Keep your days.<br><span class="accent">See your story.</span></h1>
          <p class="hero-sub reveal d1">
            {{ siteDescription }}
          </p>
          <div class="hero-actions reveal d2">
            <NuxtLink to="/login?tab=signup" class="btn-solid">Start your free trial</NuxtLink>
            <p class="fine">{{ trialNote }}</p>
          </div>
        </div>
        <figure class="hero-visual reveal d2">
          <img :src="heroPreview.src" :alt="heroPreview.alt" :width="heroPreview.width" :height="heroPreview.height" fetchpriority="high">
        </figure>
        <!-- Native app routing on phones is pending until the store listings are live (T0044). -->
        <p class="fine hero-platforms">On the web now · iPhone and Android apps coming soon</p>
      </section>

      <section id="timeline" class="chapter-section tone-b">
        <div class="wrap">
          <p class="chapter reveal"><span>I</span>Your story</p>
          <h2 class="title reveal d1">Your life, <span class="accent">in chapters.</span></h2>
          <p class="lede reveal d1">
            Phases, milestones and ordinary days, arranged across the years with the photos that make them yours.
          </p>
          <div class="frame frame-wide reveal d2">
            <span class="frame-note">Timeline · example account · capture pending</span>
          </div>
        </div>
      </section>

      <section id="home" class="chapter-section tone-a">
        <div class="wrap">
          <p class="chapter reveal"><span>II</span>One home</p>
          <h2 class="title reveal d1">Your memories are everywhere.<br><span class="accent">Give them one home.</span></h2>
          <p class="lede reveal d1">
            Photos in one app, notes in another, milestones nowhere at all. All My Days keeps them together, in order, and private.
          </p>

          <div class="gather reveal d2">
            <div class="gather-side">
              <p class="gather-label">Scattered across apps</p>
              <div class="scatter" aria-hidden="true">
                <div class="frag frag-roll">
                  <div class="roll-grid">
                    <img v-for="src in rollPhotos" :key="src" :src="src" alt="" width="96" height="96" loading="lazy">
                  </div>
                  <p class="frag-meta">Recents <span>12,408</span></p>
                </div>
                <div class="frag frag-note">
                  <p class="note-title">Lisbon??</p>
                  <p class="note-body">that café by the tram stop. go back with someone</p>
                  <p class="frag-meta">Notes · 3 Apr 2021</p>
                </div>
                <div class="frag frag-streak">
                  <p class="streak-title">Run <span>9 day streak</span></p>
                  <div class="streak-dots">
                    <i v-for="(done, index) in streakDays" :key="index" :class="{ done }" />
                  </div>
                </div>
                <div class="frag frag-memory">
                  <img src="/landing/fragments/pepper-beach.webp" alt="" width="44" height="44" loading="lazy">
                  <div>
                    <p class="memory-title">On this day</p>
                    <p class="frag-meta">2 years ago · 14 photos</p>
                  </div>
                </div>
                <div class="frag frag-post">
                  <img src="/landing/fragments/dinner-friends.webp" alt="" width="240" height="160" loading="lazy">
                  <p class="frag-meta">♡ 128 · 12 comments</p>
                </div>
              </div>
            </div>

            <div class="gather-side">
              <p class="gather-label">Kept as one story</p>
              <ol class="spine" aria-label="Example: the same life on a story timeline">
                <li
                  v-for="(moment, index) in spineMoments"
                  :key="moment.title"
                  class="spine-moment"
                  :class="moment.toneClass"
                  :style="{ gridRow: index + 1 }"
                >
                  <img :src="moment.photo" alt="" width="64" height="64" loading="lazy">
                  <div>
                    <p class="spine-title">{{ moment.title }}</p>
                    <p class="spine-date">{{ moment.date }}</p>
                  </div>
                </li>
                <li
                  v-for="phase in spinePhases"
                  :key="phase.label"
                  class="spine-phase"
                  :class="phase.toneClass"
                  :style="{ gridRow: phase.row }"
                  aria-hidden="true"
                >
                  <em>{{ phase.label }}</em>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section class="chapter-section tone-b">
        <div class="wrap">
          <article v-for="(moment, index) in moments" :id="moment.id" :key="moment.id" class="scene" :class="{ flip: index % 2 === 1 }">
            <div class="scene-copy reveal">
              <p class="chapter"><span>{{ moment.numeral }}</span>{{ moment.chapter }}</p>
              <h2 class="title title-left">{{ moment.title }} <span class="accent">{{ moment.accent }}</span></h2>
              <p class="lede lede-left">{{ moment.desc }}</p>
            </div>
            <div class="frame frame-scene reveal d1">
              <span class="frame-note">{{ moment.preview }} · capture pending</span>
            </div>
          </article>
        </div>
      </section>

      <section id="privacy" class="chapter-section tone-a">
        <div class="wrap privacy">
          <div class="privacy-head reveal">
            <h2 class="title title-left">Private <span class="accent">by design.</span></h2>
            <p class="lede lede-left">A record of your life deserves the same care you would give a diary in a drawer.</p>
          </div>
          <dl class="guarantees reveal d1">
            <div v-for="item in privacyGuarantees" :key="item.title">
              <dt>{{ item.title }}</dt>
              <dd>{{ item.desc }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section id="faq" class="chapter-section tone-b">
        <div class="wrap faq">
          <h2 class="title title-left reveal">Questions, <span class="accent">answered.</span></h2>
          <div class="faq-list reveal d1">
            <details v-for="item in faqs" :key="item.q">
              <summary>{{ item.q }}</summary>
              <p>{{ item.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <section class="closing tone-a">
        <h2 class="closing-title reveal">Begin your <span class="accent">timeline.</span></h2>
        <p class="fine reveal d1">{{ trialNote }}</p>
        <div class="closing-actions reveal d2">
          <NuxtLink to="/login?tab=signup" class="btn-solid">Start your free trial</NuxtLink>
          <NuxtLink to="/pricing" class="btn-quiet">See pricing</NuxtLink>
        </div>
      </section>
    </main>

    <footer class="footer tone-b">
      <div class="wrap footer-inner">
        <NuxtLink to="/" class="brand" aria-label="All My Days home">
          <Logo class="brand-mark" />
          <BrandWordmark class="brand-word" />
        </NuxtLink>
        <nav class="footer-nav" aria-label="Footer">
          <NuxtLink to="#start">How it starts</NuxtLink>
          <NuxtLink v-for="doc in LEGAL_DOCUMENTS" :key="doc.id" :to="doc.to">{{ doc.label }}</NuxtLink>
          <a :href="`mailto:${LEGAL_COMPANY.email}`">Contact</a>
        </nav>
        <p class="fine">© 2026 All My Days · Private by default.</p>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* Invariants: dark only (page colorMode); two faces (Outfit display, Source Sans 3 text); the brand name is
   always Logo + BrandWordmark (outlined Varela Round), never live text; sections alternate tone-a / tone-b;
   one accent (blue) for actions, and its softer tone for the second phrase of titles; content is readable before any script runs (reveal is progressive). */
:global(html) {
  scroll-behavior: smooth;
}

.landing-page,
.landing-page *,
.landing-page *::before,
.landing-page *::after {
  box-sizing: border-box;
}

.landing-page {
  --lp-bg: #0a0a0c;
  --lp-bg-2: #111114;
  --lp-surface: #17171b;
  --lp-line: rgba(255, 255, 255, 0.07);
  --lp-line-2: rgba(255, 255, 255, 0.12);
  --lp-t1: #f2f0eb;
  --lp-t2: #9a978f;
  --lp-t3: #5d5b56;
  --lp-primary: #3b82f6;
  --lp-primary-b: #60a5fa;
  --lp-accent-text: #7ea6f8;
  --lp-amber: #e6a23c;
  --lp-rose: #e05c7a;
  --lp-teal: #3dbfa8;
  --lp-max: 1120px;
  --lp-ease: cubic-bezier(0.16, 1, 0.3, 1);
  --lp-display: 'Outfit', var(--font-display, system-ui), sans-serif;
  --lp-text: 'Source Sans 3', var(--font-sans, system-ui), sans-serif;
  --lp-gutter: clamp(20px, 5vw, 48px);
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  background: var(--lp-bg);
  color: var(--lp-t1);
  font-family: var(--lp-text);
  font-size: 17px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

.landing-page a {
  color: inherit;
  text-decoration: none;
}

.landing-page :focus-visible {
  outline: 2px solid color-mix(in srgb, var(--lp-primary) 70%, white);
  outline-offset: 4px;
  border-radius: 6px;
}

.tone-a { background: var(--lp-bg); }
.tone-b { background: var(--lp-bg-2); }
.tone-blue { --tone: var(--lp-primary); }
.tone-amber { --tone: var(--lp-amber); }
.tone-rose { --tone: var(--lp-rose); }

.wrap {
  width: 100%;
  max-width: var(--lp-max);
  margin: 0 auto;
}

/* Brand */
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--lp-t1);
}

.brand-mark {
  height: 26px;
}

.brand-word {
  height: 15px;
}

/* Navigation */
.nav {
  position: fixed;
  inset: 0 0 auto;
  z-index: 400;
  display: flex;
  height: 64px;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 0 var(--lp-gutter);
  border-bottom: 1px solid transparent;
  transition: background 0.3s, border-color 0.3s;
}

.nav.scrolled {
  border-bottom-color: var(--lp-line);
  background: rgba(10, 10, 12, 0.78);
  backdrop-filter: blur(18px) saturate(1.4);
  -webkit-backdrop-filter: blur(18px) saturate(1.4);
}

.nav-links {
  display: flex;
  gap: 30px;
  font-family: var(--lp-display);
  font-size: 14px;
  color: var(--lp-t2);
}

.nav-links a:hover,
.nav-signin:hover,
.footer-nav a:hover {
  color: var(--lp-t1);
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 18px;
}

.nav-signin {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 14px;
}

/* Actions: one solid accent, one quiet text action. */
.btn-solid,
.btn-quiet {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 500;
  white-space: nowrap;
  transition: background 0.2s, color 0.2s;
}

.btn-solid {
  padding: 13px 28px;
  background: var(--lp-primary);
  color: #fff;
}

.btn-solid:hover {
  background: var(--lp-primary-b);
}

.btn-small {
  padding: 8px 16px;
  font-size: 14px;
}

.btn-quiet {
  padding: 13px 18px;
  color: var(--lp-primary-b);
}

.btn-quiet:hover {
  color: var(--lp-t1);
}

.accent {
  color: var(--lp-accent-text);
}

.fine {
  color: var(--lp-t2);
  font-size: 14px;
}

/* Hero */
.hero {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow: hidden;
  padding: clamp(128px, 18vh, 176px) var(--lp-gutter) 72px;
  text-align: center;
}

.stars {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.hero-copy,
.hero-visual,
.hero-platforms {
  position: relative;
  z-index: 1;
}

.hero-title {
  font-family: var(--lp-display);
  font-size: clamp(44px, 7.4vw, 96px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 1.02;
}

.hero-sub {
  max-width: 40ch;
  margin: 28px auto 0;
  color: var(--lp-t2);
  font-size: clamp(18px, 1.6vw, 21px);
  line-height: 1.5;
}

.hero-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  margin-top: 36px;
}

.hero-visual {
  width: min(100%, 1040px);
  margin: clamp(56px, 8vw, 96px) 0 0;
}

.hero-visual img {
  display: block;
  width: 100%;
  height: auto;
  border: 1px solid var(--lp-line-2);
  border-radius: 22px;
  box-shadow: 0 40px 120px rgba(0, 0, 0, 0.6), 0 0 0 8px rgba(255, 255, 255, 0.015);
}

.hero-platforms {
  margin-top: 28px;
  font-size: 13px;
}

/* Chapters: a documentary rhythm of numeral, title, short lede, then the product. */
.chapter-section {
  padding: clamp(96px, 13vw, 168px) var(--lp-gutter);
}

.chapter {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-bottom: 22px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 13px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.chapter span {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  color: var(--lp-t1);
  letter-spacing: 0.12em;
}

.chapter span::after {
  content: '';
  width: 36px;
  height: 1px;
  background: var(--lp-line-2);
}

.title {
  font-family: var(--lp-display);
  font-size: clamp(32px, 4.6vw, 58px);
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.06;
  text-align: center;
  text-wrap: balance;
}

.lede {
  max-width: 46ch;
  margin: 22px auto 0;
  color: var(--lp-t2);
  font-size: clamp(17px, 1.4vw, 19px);
  line-height: 1.6;
  text-align: center;
  text-wrap: pretty;
}

.title-left,
.lede-left {
  margin-left: 0;
  text-align: left;
}

/* Product frames: placeholders until the demo-account captures land. */
.frame {
  display: flex;
  align-items: flex-end;
  justify-content: flex-start;
  padding: 18px 22px;
  border: 1px solid var(--lp-line-2);
  border-radius: 22px;
  background:
    radial-gradient(120% 80% at 50% 0%, rgba(59, 130, 246, 0.06), transparent 60%),
    var(--lp-surface);
}

.frame-wide {
  aspect-ratio: 16 / 9;
  margin-top: clamp(48px, 7vw, 80px);
}

.frame-scene {
  aspect-ratio: 4 / 3;
}

.frame-note {
  color: var(--lp-t3);
  font-family: var(--lp-display);
  font-size: 12px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

/* II · One home: fragments on the left, the same life kept in order on the right. */
.gather {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: clamp(32px, 6vw, 96px);
  margin-top: clamp(56px, 8vw, 96px);
}

.gather-label {
  margin-bottom: 22px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--lp-line);
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 13px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.scatter {
  position: relative;
  height: 440px;
}

.frag {
  position: absolute;
  padding: 12px;
  border: 1px solid var(--lp-line-2);
  border-radius: 16px;
  background: #1a1a1f;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}

.frag-meta {
  margin-top: 8px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 12px;
}

.frag-meta span {
  color: var(--lp-t3);
}

.frag-roll { top: 0; left: 2%; width: 232px; transform: rotate(-4deg); }
.frag-note { top: 34px; right: 2%; width: 210px; transform: rotate(3deg); background: #221f17; border-color: rgba(230, 162, 60, 0.18); }
.frag-streak { top: 214px; left: 30%; width: 236px; transform: rotate(-1.5deg); }
.frag-memory { bottom: 34px; left: 0; display: flex; align-items: center; gap: 12px; width: 230px; border-radius: 20px; transform: rotate(2.5deg); background: rgba(40, 40, 46, 0.92); }
.frag-post { right: 4%; bottom: 0; width: 196px; transform: rotate(-3deg); }

.roll-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  overflow: hidden;
  border-radius: 8px;
}

.roll-grid img,
.frag-post img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
}

.frag-post img {
  aspect-ratio: 3 / 2;
  border-radius: 8px;
}

.frag-memory img {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  object-fit: cover;
}

.note-title,
.streak-title,
.memory-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 15px;
  font-weight: 500;
}

.note-body {
  margin-top: 4px;
  color: #cfc6b3;
  font-size: 14px;
  line-height: 1.45;
}

.streak-title span {
  margin-left: 6px;
  color: var(--lp-t2);
  font-size: 12px;
  font-weight: 400;
}

.streak-dots {
  display: grid;
  grid-template-columns: repeat(14, 1fr);
  gap: 4px;
  margin-top: 10px;
}

.streak-dots i {
  aspect-ratio: 1;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
}

.streak-dots i.done {
  background: var(--lp-teal);
}

.memory-title + .frag-meta {
  margin-top: 2px;
}

.spine {
  display: grid;
  grid-template-columns: 26px 1fr;
  column-gap: 18px;
  row-gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.spine-phase {
  position: relative;
  grid-column: 1;
  border-radius: 999px;
  background: color-mix(in srgb, var(--tone) 55%, transparent);
}

.spine-phase em {
  position: absolute;
  top: 50%;
  left: 50%;
  color: rgba(255, 255, 255, 0.92);
  font-family: var(--lp-display);
  font-size: 11px;
  font-style: normal;
  letter-spacing: 0.04em;
  white-space: nowrap;
  transform: translate(-50%, -50%) rotate(180deg);
  writing-mode: vertical-rl;
}

.spine-moment {
  display: flex;
  grid-column: 2;
  align-items: center;
  gap: 14px;
  padding: 10px;
  border: 1px solid var(--lp-line-2);
  border-left: 3px solid var(--tone);
  border-radius: 14px;
  background: var(--lp-surface);
}

.spine-moment img {
  width: 64px;
  height: 64px;
  flex-shrink: 0;
  border-radius: 10px;
  object-fit: cover;
}

.spine-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 500;
  line-height: 1.3;
}

.spine-date {
  color: var(--lp-t2);
  font-size: 14px;
}

/* III–V · scenes: copy and product side by side, alternating. */
.scene {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  align-items: center;
  gap: clamp(32px, 6vw, 96px);
  scroll-margin-top: 96px;
}

.scene + .scene {
  margin-top: clamp(96px, 12vw, 160px);
}

.scene.flip .scene-copy {
  order: 2;
}

.scene .chapter {
  justify-content: flex-start;
}

/* Privacy and questions: lists, not cards. */
.privacy {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: clamp(32px, 6vw, 96px);
}

.guarantees {
  margin: 0;
}

.guarantees div {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: 24px;
  padding: 22px 0;
  border-top: 1px solid var(--lp-line);
}

.guarantees div:last-child {
  border-bottom: 1px solid var(--lp-line);
}

.guarantees dt {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 17px;
  font-weight: 500;
}

.guarantees dd {
  margin: 0;
  color: var(--lp-t2);
  font-size: 16px;
}

.faq {
  max-width: 820px;
}

.faq-list {
  margin-top: 40px;
  border-top: 1px solid var(--lp-line);
}

.faq-list details {
  border-bottom: 1px solid var(--lp-line);
}

.faq-list summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 0;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 500;
  cursor: pointer;
  list-style: none;
}

.faq-list summary::-webkit-details-marker {
  display: none;
}

.faq-list summary::after {
  content: '+';
  color: var(--lp-t2);
  font-size: 22px;
  font-weight: 300;
  line-height: 1;
}

.faq-list details[open] summary::after {
  content: '−';
}

.faq-list p {
  max-width: 62ch;
  padding-bottom: 22px;
  color: var(--lp-t2);
}

/* Closing */
.closing {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
  padding: clamp(120px, 16vw, 200px) var(--lp-gutter);
  text-align: center;
}

.closing-title {
  font-family: var(--lp-display);
  font-size: clamp(40px, 6.4vw, 84px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 1.04;
}

.closing-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
}

/* Footer */
.footer {
  padding: 40px var(--lp-gutter);
  border-top: 1px solid var(--lp-line);
}

.footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 20px 32px;
}

.footer-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
  color: var(--lp-t2);
  font-size: 14px;
}

/* Progressive reveal: hidden only after the observer is live, never for reduced motion. */
.reveal {
  transition: opacity 0.9s var(--lp-ease), transform 0.9s var(--lp-ease);
}

.d1 { transition-delay: 0.08s; }
.d2 { transition-delay: 0.16s; }

@media (prefers-reduced-motion: no-preference) {
  .reveal-ready .reveal:not(.in) {
    opacity: 0;
    transform: translateY(16px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .landing-page *,
  .landing-page *::before,
  .landing-page *::after {
    scroll-behavior: auto !important;
    transition-duration: 0.001ms !important;
  }
}

@media (max-width: 900px) {
  .gather,
  .scene,
  .privacy {
    grid-template-columns: 1fr;
  }

  .scene.flip .scene-copy {
    order: 0;
  }

  .scatter {
    max-width: 460px;
    margin: 0 auto;
  }
}

@media (max-width: 720px) {
  .nav-links {
    display: none;
  }

  .guarantees div {
    grid-template-columns: 1fr;
    gap: 6px;
  }
}

@media (max-width: 520px) {
  .nav {
    height: 58px;
  }

  .nav-actions {
    gap: 12px;
  }

  .brand-word {
    display: none;
  }

  .scatter {
    height: 400px;
  }

  .frag-roll { left: 0; width: 176px; }
  .frag-note { top: 26px; right: 0; width: 156px; }
  .frag-streak { top: 186px; left: 8%; width: 214px; }
  .frag-memory { bottom: 40px; z-index: 1; width: 188px; }
  .frag-post { right: 0; width: 136px; }
}
</style>
