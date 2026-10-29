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
  'Journal your days, save the moments that matter, and see them become a private timeline of your life.'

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
  alt: 'All My Days app dashboard preview',
  imageWidth: 1097,
  imageHeight: 946,
  frameWidth: '100%',
  frameHeight: 'auto',
  frameMobileWidth: '380px',
  frameAspectRatio: '1097 / 946'
} as const

const heroPreviewFrameStyle = {
  '--hero-preview-width': heroPreview.frameWidth,
  '--hero-preview-height': heroPreview.frameHeight,
  '--hero-preview-mobile-width': heroPreview.frameMobileWidth,
  '--hero-preview-aspect-ratio': heroPreview.frameAspectRatio
}

const navLinks = [
  { label: 'Timeline', to: '#timeline' },
  { label: 'How it starts', to: '#start' },
  { label: 'Privacy', to: '#privacy' },
  { label: 'Pricing', to: '/pricing' }
]

// The places a life is scattered today; generic kinds only (no vendor names, no implied imports).
const scatterTools = [
  { key: 'camera', label: 'Camera roll', note: 'Thousands of photos, no story', iconName: 'i-lucide-camera', toneClass: 'tone-blue' },
  { key: 'notes', label: 'Notes app', note: 'Written once, never found', iconName: 'i-lucide-notebook-pen', toneClass: 'tone-teal' },
  { key: 'habits', label: 'Habit tracker', note: 'Streaks without the why', iconName: 'i-lucide-circle-check-big', toneClass: 'tone-amber' },
  { key: 'memories', label: 'Photo memories', note: 'Moments without context', iconName: 'i-lucide-images', toneClass: 'tone-green' },
  { key: 'social', label: 'Social feed', note: 'Your life, edited for others', iconName: 'i-lucide-share-2', toneClass: 'tone-rose' }
]

// The three demo moments (docs/landing-strategy.md): start, keep today, rediscover.
// `preview` labels the placeholder until the demo-account capture replaces it.
const moments = [
  {
    id: 'start',
    titleStart: 'Start with a few',
    titleEm: 'moments.',
    desc:
      'Speak or type a few memories, big or small, and watch them take their place on your timeline. Review and edit everything before it is added. Your first chapters, in one sitting.',
    tag: 'Your first chapters',
    tagClass: 'tag-p',
    preview: 'Recording · first timeline (pending capture)',
    reverse: false,
    icon: 'dashboard'
  },
  {
    id: 'today',
    titleStart: 'Keep',
    titleEm: 'today.',
    desc:
      'A calm daily journal for the small things: a line, a photo, how the day felt. When a day deserves remembering, save it to your story. Track a few habits alongside, if you like.',
    tag: 'Journal',
    tagClass: 'tag-g',
    preview: 'Journal day (pending capture)',
    reverse: true,
    icon: 'journal'
  },
  {
    id: 'rediscover',
    titleStart: 'Rediscover what',
    titleEm: 'mattered.',
    desc:
      'On an ordinary day, All My Days brings back a moment from a year ago, six months ago, or the day a chapter began. The longer you keep your days, the more it gives back.',
    tag: 'From your journey',
    tagClass: 'tag-r',
    preview: 'Resurfaced memory (pending capture)',
    reverse: false,
    icon: 'journey'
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
  {
    icon: 'i-lucide-lock-keyhole',
    title: 'Private by default',
    desc:
      'Your journal, memories, habits, and life timeline are visible only to you.'
  },
  {
    icon: 'i-lucide-badge-x',
    title: 'No ads. No training.',
    desc:
      'Personal entries and photos are not sold, used for targeted ads, or used to train models.'
  },
  {
    icon: 'i-lucide-image',
    title: 'Protected media',
    desc:
      'Photos and videos stay private. Shared access links are temporary, not public.'
  },
  {
    icon: 'i-lucide-database-backup',
    title: 'Your data is yours',
    desc:
      'Export your archive, delete your account, and leave without being trapped.'
  },
  {
    icon: 'i-lucide-sparkles',
    title: 'Optional AI',
    desc:
      'AI features are opt-in and only process the data needed for the feature.'
  }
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
      <NuxtLink to="/" class="nav-logo" aria-label="All My Days home">
        <img class="logo-mark -mx-1" src="/icon-192.png" alt="" width="192" height="192" aria-hidden="true">
        All My Days
      </NuxtLink>
      <div class="nav-links" aria-label="Page sections">
        <NuxtLink v-for="link in navLinks" :key="link.to" :to="link.to">
          {{ link.label }}
        </NuxtLink>
      </div>
      <div class="nav-right">
        <NuxtLink to="/login" class="nav-signin">Sign in</NuxtLink>
        <NuxtLink to="/login?tab=signup" class="btn btn-p">
          <span>Start free trial</span>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </NuxtLink>
      </div>
    </nav>

    <main>
      <section class="hero">
        <canvas ref="starsCanvas" class="stars" aria-hidden="true" />

        <div class="hero-inner">
          <div>
            <h1 class="hero-h1 reveal">
              Keep your days.<br>
              <em>See your story.</em>
            </h1>
            <p class="hero-body reveal d1">
              Journal your days, save the moments that matter, and see them become
              a private timeline of your life.
            </p>
            <div class="platform-block reveal d2">
              <NuxtLink to="/login?tab=signup" class="cta-primary">
                <span>Start your free trial</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </NuxtLink>
              <p class="trial-note">{{ trialNote }}</p>
              <!-- Native app routing on phones is pending until the store listings are live (T0044). -->
              <span class="coming-soon-note">iPhone and Android apps coming soon</span>
            </div>
          </div>

          <div class="hero-visual reveal d1">
            <div class="hero-ph" :style="heroPreviewFrameStyle">
              <img
                :src="heroPreview.src"
                :alt="heroPreview.alt"
                :width="heroPreview.imageWidth"
                :height="heroPreview.imageHeight"
              >
            </div>
          </div>
        </div>
      </section>

      <section id="timeline" class="timeline-section">
        <div class="tl-inner">
          <div class="section-split tl-top">
            <h2 class="section-h reveal">Your life, <em>in chapters.</em></h2>
            <p class="section-sub reveal d2">
              Phases, milestones and everyday moments, arranged across the years with the photos
              that make them yours.
            </p>
          </div>
          <div class="ph-block ph-wide reveal d2">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
              <line x1="12" y1="2" x2="12" y2="22" />
              <circle cx="12" cy="5" r="2.2" />
              <circle cx="12" cy="12" r="2.2" />
              <circle cx="12" cy="19" r="2.2" />
              <line x1="12" y1="5" x2="19" y2="5" />
              <line x1="12" y1="12" x2="5" y2="12" />
              <line x1="12" y1="19" x2="19" y2="19" />
            </svg>
            <span class="ph-block-label">Timeline clip · example account (pending capture)</span>
          </div>
        </div>
      </section>

      <section id="story" class="story-section">
        <div class="story-inner">
          <div class="section-split section-split-reverse story-section-header">
            <h2 class="section-h reveal">
              Your memories are everywhere.<br><em>Now they have a home.</em>
            </h2>
            <p class="section-sub reveal d1">
              Photos in one app, thoughts in another, milestones nowhere at all. All My Days keeps
              your story together, privately, without turning it into another feed.
            </p>
          </div>

          <div class="scatter reveal d2">
            <ul class="scatter-tools" aria-label="Where memories are scattered today">
              <li v-for="tool in scatterTools" :key="tool.key" class="scatter-chip" :class="tool.toneClass">
                <span class="scatter-chip-icon" aria-hidden="true">
                  <UIcon :name="tool.iconName" />
                </span>
                <span class="scatter-chip-text">
                  <span class="scatter-chip-label">{{ tool.label }}</span>
                  <span class="scatter-chip-note">{{ tool.note }}</span>
                </span>
              </li>
            </ul>
            <svg class="scatter-lines" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
              <path d="M100 0 C 100 70, 500 50, 500 120" />
              <path d="M300 0 C 300 70, 500 55, 500 120" />
              <path d="M500 0 L 500 120" />
              <path d="M700 0 C 700 70, 500 55, 500 120" />
              <path d="M900 0 C 900 70, 500 50, 500 120" />
            </svg>
            <div class="story-hub">
              <img class="story-hub-logo" src="/icon-192.png" alt="" width="192" height="192" aria-hidden="true">
              <strong>All My Days</strong>
            </div>
          </div>
        </div>
      </section>

      <section id="features" class="features-section">
        <div class="features-inner">
          <div class="section-split section-split-reverse features-header">
            <h2 class="section-h reveal">
              Begin with a few memories.<br><em>Keep what follows.</em>
            </h2>
            <p class="section-sub reveal d2">No blank page, no streak to keep up. Just your story, growing with you.</p>
          </div>

          <div class="feature-rows">
            <div
              v-for="moment in moments"
              :id="moment.id"
              :key="moment.id"
              class="feature-row reveal"
              :class="{ reverse: moment.reverse }"
            >
              <div class="feature-copy">
                <div class="feature-title-row">
                  <h3 class="feature-title">
                    {{ moment.titleStart }} <em>{{ moment.titleEm }}</em>
                  </h3>
                  <span class="feature-tag" :class="moment.tagClass">{{ moment.tag }}</span>
                </div>
                <p class="feature-desc">{{ moment.desc }}</p>
              </div>
              <div class="feature-ph">
                <div class="feature-ph-inner">
                  <svg v-if="moment.icon === 'dashboard'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="3" />
                    <line x1="3" y1="9" x2="21" y2="9" />
                    <line x1="9" y1="21" x2="9" y2="9" />
                  </svg>
                  <svg v-else-if="moment.icon === 'journal'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <svg v-else width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                    <path d="M4 6.5C6.8 4.1 9.7 4 12 6.1s5.2 2 8-.4" />
                    <path d="M4 12c2.8-2.4 5.7-2.5 8-.4s5.2 2 8-.4" />
                    <path d="M4 17.5c2.8-2.4 5.7-2.5 8-.4s5.2 2 8-.4" />
                    <circle cx="12" cy="12" r="2.2" />
                  </svg>
                  <span class="feature-ph-label">{{ moment.preview }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="privacy" class="for-section">
        <div class="for-inner">
          <div class="trust-panel reveal d2">
            <div class="trust-anchor">
              <div class="trust-seal" aria-hidden="true">
                <UIcon name="i-lucide-shield-check" class="trust-seal-icon" />
              </div>
              <div>
                <h2 class="section-h trust-anchor-title">
                  Your life data<br><em>stays yours.</em>
                </h2>
                <p class="section-sub trust-anchor-copy">
                  All My Days is designed around the privacy guarantees a personal life archive deserves from day one.
                </p>
              </div>
            </div>
            <div class="trust-list">
              <article v-for="guarantee in privacyGuarantees" :key="guarantee.title" class="trust-item">
                <div class="trust-title-row">
                  <UIcon :name="guarantee.icon" class="trust-icon" />
                  <h3>{{ guarantee.title }}</h3>
                </div>
                <p>{{ guarantee.desc }}</p>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" class="faq-section">
        <div class="faq-inner">
          <h2 class="section-h reveal">Questions, <em>answered.</em></h2>
          <div class="faq-list reveal d1">
            <details v-for="item in faqs" :key="item.q" class="faq-item">
              <summary>{{ item.q }}</summary>
              <p>{{ item.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <section class="final-cta">
        <div class="final-cta-inner">
          <h2 class="reveal"><em>Begin your timeline.</em></h2>
          <p class="sub reveal d1 pt-6">
            {{ trialNote }}
          </p>
          <div class="final-btns reveal d2">
            <NuxtLink to="/login?tab=signup" class="cta-primary final-primary">
              <span>Start your free trial</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </NuxtLink>
            <NuxtLink to="/pricing" class="compare-link">
              <span>See pricing</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M9 18l6-6-6-6" />
              </svg>
            </NuxtLink>
          </div>
        </div>
      </section>
    </main>

    <footer class="footer">
      <div class="footer-inner">
        <div class="footer-logo">
          <img class="logo-mark" src="/icon-192.png" alt="" width="192" height="192" aria-hidden="true">
          All My Days
        </div>
        <nav class="footer-nav" aria-label="Footer">
          <NuxtLink to="#start">How it starts</NuxtLink>
          <NuxtLink v-for="doc in LEGAL_DOCUMENTS" :key="doc.id" :to="doc.to">{{ doc.label }}</NuxtLink>
          <a :href="`mailto:${LEGAL_COMPANY.email}`">Contact</a>
        </nav>
        <div class="footer-r">
          <span>© 2026 All My Days</span>
          <span>Private by default. Your data stays yours.</span>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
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
  --lp-card: #111114;
  --lp-card2: #17171b;
  --lp-raise: #1e1e23;
  --lp-input: #0d0d10;
  --lp-b: rgba(255, 255, 255, 0.055);
  --lp-bm: rgba(255, 255, 255, 0.09);
  --lp-bh: rgba(59, 130, 246, 0.3);
  --lp-t1: #f0eee9;
  --lp-t2: #8a8880;
  --lp-t3: #3e3d3a;
  --lp-primary: #3b82f6;
  --lp-primary-b: #60a5fa;
  --lp-primary-d: rgba(59, 130, 246, 0.1);
  --lp-primary-g: rgba(59, 130, 246, 0.2);
  --lp-sand: #7a7670;
  --lp-green: #52c97a;
  --lp-amber: #e6a23c;
  --lp-rose: #e05c7a;
  --lp-teal: #3dbfa8;
  --lp-gold: #c9a96e;
  --lp-max: 1160px;
  --lp-r: 12px;
  --lp-rl: 20px;
  --lp-rxl: 28px;
  --lp-ease: cubic-bezier(0.16, 1, 0.3, 1);
  --lp-display: 'IBM Plex Sans', var(--font-title, system-ui), sans-serif;
  --lp-sans: 'Source Sans 3', var(--font-sans, system-ui), sans-serif;
  --lp-body: 'Outfit', var(--font-display, system-ui), sans-serif;
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  background: var(--lp-bg);
  color: var(--lp-t1);
  font-family: var(--lp-body);
  font-size: 16px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

.landing-page::after {
  content: '';
  position: fixed;
  inset: 0;
  z-index: 998;
  pointer-events: none;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.035'/%3E%3C/svg%3E");
  opacity: 0.45;
}

.landing-page a {
  color: inherit;
  text-decoration: none;
}

.landing-page h1,
.landing-page h2,
.landing-page h3,
.landing-page h4 {
  font-family: var(--lp-display);
  font-weight: 400;
  line-height: 1.12;
}

.landing-page em {
  font-style: italic;
}

.nav {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 400;
  display: flex;
  width: 100%;
  height: 68px;
  align-items: center;
  justify-content: space-between;
  gap: 22px;
  padding: 0 max(28px, calc((100vw - var(--lp-max)) / 2));
  border-bottom: 1px solid rgba(255, 255, 255, 0.055);
  background: rgba(10, 10, 12, 0.46);
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.12);
  transition: background 0.25s, border-color 0.25s, box-shadow 0.25s, backdrop-filter 0.25s;
  backdrop-filter: blur(14px) saturate(125%);
}

.nav.scrolled {
  border-color: var(--lp-bm);
  background: rgba(10, 10, 12, 0.78);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(22px) saturate(135%);
}

.nav-logo,
.footer-logo {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 17px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.nav-logo {
  font-family: var(--lp-body);
  flex: 0 0 auto;
  letter-spacing: 0;
}

.nav-logo .logo-mark {
  width: 32px;
  height: 32px;
}

.logo-mark {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: block;
  border-radius: 8px;
  object-fit: contain;
}

.nav-links {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 30px;
  min-width: 0;
  color: var(--lp-t2);
  font-family: var(--lp-sans);
  font-size: 14px;
}

.nav-links a,
.nav-signin,
.footer-nav a {
  transition: color 0.2s;
}

.nav-links a:hover,
.nav-links a:focus-visible,
.nav-signin:hover,
.nav-signin:focus-visible {
  color: var(--lp-t1);
}

.nav-right {
  display: flex;
  align-items: center;
  gap: 16px;
  flex: 0 0 auto;
}

.nav-signin {
  color: var(--lp-t2);
  font-family: var(--lp-sans);
  font-size: 13.5px;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 38px;
  padding: 0 14px;
  border: 0;
  border-radius: 13px;
  font-family: var(--lp-sans);
  font-size: 13.5px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.2s var(--lp-ease);
}

.btn-p {
  background: var(--lp-primary);
  color: #fff;
}

.btn-p:hover,
.btn-p:focus-visible {
  background: var(--lp-primary-b);
  box-shadow: 0 0 24px var(--lp-primary-g);
  transform: translateY(-1px);
}

.hero {
  position: relative;
  display: flex;
  min-height: 100vh;
  align-items: center;
  overflow: hidden;
  padding: 100px 36px 72px;
  background: var(--lp-bg);
}

.stars {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.hero::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    radial-gradient(circle at 50% 45%, transparent 0 34%, rgba(10, 10, 12, 0.42) 72%),
    linear-gradient(90deg, rgba(10, 10, 12, 0.16), transparent 26%, transparent 74%, rgba(10, 10, 12, 0.2));
}

.hero-inner {
  position: relative;
  z-index: 2;
  display: grid;
  width: 100%;
  max-width: var(--lp-max);
  align-items: center;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  margin: 0 auto;
}

.hero-h1 {
  margin-bottom: 22px;
  color: var(--lp-t1);
  font-size: clamp(40px, 4.2vw, 62px);
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1.06;
}

.hero-h1 em,
.section-h em,
.feature-title em,
.final-cta h2 em {
  color: var(--lp-primary);
}

.hero-body {
  max-width: 500px;
  margin-bottom: 34px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: clamp(15px, 1.5vw, 19px);
  font-style: italic;
  font-weight: 300;
  line-height: 1.6;
}

.platform-block {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cta-primary {
  display: inline-flex;
  width: fit-content;
  align-items: center;
  gap: 10px;
  padding: 13px 26px;
  border-radius: 12px;
  background: var(--lp-primary);
  color: #fff;
  font-family: var(--lp-sans);
  font-size: 15px;
  font-weight: 500;
  transition: all 0.22s var(--lp-ease);
}

.btn svg,
.cta-primary svg {
  flex-shrink: 0;
}

.cta-primary:hover,
.cta-primary:focus-visible {
  background: var(--lp-primary-b);
  box-shadow: 0 0 32px var(--lp-primary-g);
  transform: translateY(-1px);
}

.final-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.coming-soon-note,
.final-coming {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 11.5px;
}

.coming-soon-note::before,
.final-coming::before {
  content: '';
  width: 5px;
  height: 5px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--lp-gold);
  opacity: 0.7;
}

.hero-visual {
  position: relative;
  isolation: isolate;
}

.hero-visual::before {
  content: '';
  position: absolute;
  inset: -14% -9% -13%;
  z-index: -1;
  border-radius: 40%;
  background:
    radial-gradient(ellipse at 52% 48%, rgba(59, 130, 246, 0.13), transparent 58%),
    radial-gradient(circle at 74% 30%, rgba(139, 92, 246, 0.09), transparent 38%);
  filter: blur(30px);
  opacity: 0.68;
  transform: rotate(-4deg);
}

.hero-ph {
  position: relative;
  display: flex;
  width: min(100%, var(--hero-preview-width));
  height: var(--hero-preview-height);
  aspect-ratio: var(--hero-preview-aspect-ratio);
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  overflow: hidden;
  margin-left: auto;
  border: 0;
  border-radius: 34px;
  background: transparent;
  box-shadow:
    0 32px 72px rgba(0, 0, 0, 0.42),
    0 0 48px rgba(59, 130, 246, 0.08);
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 11.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  animation: float 7s ease-in-out infinite;
}

.hero-ph::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  border-radius: inherit;
  background:
    linear-gradient(145deg, rgba(255, 255, 255, 0.055), transparent 18%, transparent 78%, rgba(59, 130, 246, 0.055)),
    radial-gradient(ellipse at center, transparent 62%, rgba(10, 10, 12, 0.18) 100%);
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.055),
    inset 0 0 64px rgba(10, 10, 12, 0.2);
}

.ph-block::before,
.feature-ph-inner::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.04) 0%, transparent 55%);
}

.ph-block svg,
.feature-ph-inner svg {
  position: relative;
  z-index: 1;
  opacity: 0.15;
}

.hero-ph img {
  display: block;
  width: 100%;
  height: 100%;
  transform: scale(1.01);
  filter:
    saturate(1.03)
    contrast(1.03)
    brightness(1.03);
  border-radius: inherit;
  object-fit: cover;
}

@keyframes float {
  0%,
  100% {
    transform: translateY(0) rotate(0.4deg);
  }
  50% {
    transform: translateY(-10px) rotate(0.4deg);
  }
}

.section-h {
  margin-bottom: 0;
  color: var(--lp-t1);
  font-size: clamp(30px, 4vw, 52px);
  font-weight: 400;
  line-height: 1.1;
}

.section-sub {
  max-width: 560px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: clamp(15px, 1.5vw, 19px);
  font-style: italic;
  font-weight: 300;
  line-height: 1.6;
}

.section-split {
  display: flex;
  width: 100%;
  max-width: var(--lp-max);
  flex-direction: column;
  align-items: flex-start;
  gap: 14px;
  margin-bottom: 52px;
}

.section-split-reverse {
  align-items: flex-end;
}

.section-split .section-sub {
  margin: 0;
}

.section-split:not(.section-split-reverse) .section-h,
.section-split:not(.section-split-reverse) .section-sub {
  margin-left: 1rem;
  text-align: left;
}

.section-split-reverse .section-h,
.section-split-reverse .section-sub {
  margin-right: 1rem;
  text-align: right;
}

.story-section {
  position: relative;
  overflow: hidden;
  padding: 70px 24px 74px;
  border-top: 1px solid var(--lp-b);
  background: var(--lp-card);
}

.story-inner {
  position: relative;
  isolation: isolate;
  max-width: 1260px;
  margin: 0 auto;
}

.story-section-header {
  position: relative;
  z-index: 3;
  max-width: var(--lp-max);
  margin-right: auto;
  margin-left: auto;
}

.story-section-header .section-h {
  max-width: 680px;
  font-size: clamp(26px, 3.1vw, 42px);
}

.scatter {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.scatter-tools {
  display: grid;
  width: 100%;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* A loose, hand-placed rhythm so the chips read as scattered pieces, not a feature grid. */
.scatter-chip:nth-child(odd) {
  transform: translateY(14px);
}

.scatter-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: var(--lp-rl);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.045), rgba(255, 255, 255, 0.015)),
    #15161b;
  box-shadow:
    0 16px 40px rgba(0, 0, 0, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.045);
}

.scatter-chip-icon {
  display: flex;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  background: var(--ng);
  color: var(--nc);
  font-size: 16px;
}

.scatter-chip-text {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.scatter-chip-label {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.25;
}

.scatter-chip-note {
  color: rgba(240, 238, 233, 0.55);
  font-family: var(--lp-body);
  font-size: 12.5px;
  line-height: 1.35;
}

.tone-blue { --nc: var(--lp-primary); --ng: rgba(59, 130, 246, 0.13); }
.tone-teal { --nc: var(--lp-teal); --ng: rgba(61, 191, 168, 0.13); }
.tone-amber { --nc: var(--lp-amber); --ng: rgba(230, 162, 60, 0.13); }
.tone-green { --nc: var(--lp-green); --ng: rgba(82, 201, 122, 0.13); }
.tone-rose { --nc: var(--lp-rose); --ng: rgba(224, 92, 122, 0.13); }

.scatter-lines {
  width: 100%;
  height: 120px;
  margin-top: 18px;
}

.scatter-lines path {
  fill: none;
  stroke: rgba(240, 238, 233, 0.18);
  stroke-dasharray: 6 9;
  stroke-linecap: round;
  stroke-width: 1.3px;
  vector-effect: non-scaling-stroke;
}

.story-hub {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
  color: var(--lp-t1);
  font-family: var(--lp-body);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.015em;
  text-align: center;
}

.story-hub::before {
  content: '';
  position: absolute;
  inset: -34px;
  z-index: -1;
  border-radius: 50%;
  background:
    radial-gradient(circle, rgba(59, 130, 246, 0.14), transparent 58%),
    radial-gradient(circle, rgba(255, 255, 255, 0.055), transparent 34%);
}

.story-hub-logo {
  width: 72px;
  height: 72px;
  padding: 9px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 22px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.09), rgba(255, 255, 255, 0.025)),
    #101116;
  box-shadow:
    0 18px 46px rgba(0, 0, 0, 0.38),
    0 0 34px rgba(59, 130, 246, 0.24),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
  object-fit: contain;
}

.story-hub strong {
  font: inherit;
  line-height: 1.2;
  text-shadow: 0 0 22px rgba(59, 130, 246, 0.18);
}

.timeline-section,
.features-section,
.for-section,
.faq-section {
  position: relative;
  overflow: hidden;
  border-top: 1px solid var(--lp-b);
}

.timeline-section {
  padding: 100px 36px 110px;
  background: var(--lp-bg);
}

.tl-inner,
.features-inner,
.for-inner,
.faq-inner,
.footer-inner {
  max-width: var(--lp-max);
  margin: 0 auto;
}

.tl-top {
  text-align: left;
}

.ph-block {
  position: relative;
  display: flex;
  width: 100%;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  overflow: hidden;
  border: 1px solid var(--lp-bm);
  border-radius: var(--lp-rxl);
  background: var(--lp-input);
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 12px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.ph-wide {
  height: 400px;
}

.ph-block-label,
.feature-ph-label {
  position: relative;
  z-index: 1;
}

.features-section {
  padding: 100px 36px;
  background: var(--lp-card);
}

.feature-rows {
  display: flex;
  flex-direction: column;
  gap: 48px;
  margin-bottom: 64px;
}

.feature-row {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr 1fr;
  gap: 48px;
  /* Rows are anchor targets (#start); keep them clear of the fixed nav. */
  scroll-margin-top: 96px;
}

.feature-row.reverse {
  direction: rtl;
}

.feature-row.reverse > * {
  direction: ltr;
}

.feature-title-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  margin-bottom: 10px;
}

.feature-title {
  min-width: 0;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(20px, 2.2vw, 28px);
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.feature-desc {
  color: var(--lp-t2);
  font-family: var(--lp-body);
  font-size: clamp(15.5px, 1.25vw, 17px);
  line-height: 1.7;
  text-align: justify;
  text-align-last: left;
  text-wrap: pretty;
}

.feature-ph {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--lp-b);
  border-radius: var(--lp-rl);
  background: var(--lp-card2);
}

.feature-ph-inner {
  position: relative;
  display: flex;
  height: 200px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.feature-tag {
  display: inline-block;
  align-self: center;
  justify-self: end;
  padding: 4px 10px;
  border-radius: 4px;
  font-family: var(--lp-sans);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  line-height: 1.2;
  text-transform: uppercase;
  white-space: nowrap;
}

.tag-p {
  background: var(--lp-primary-d);
  color: var(--lp-primary);
  font-size: 12px;
}

.tag-g {
  background: rgba(82, 201, 122, 0.1);
  color: var(--lp-green);
  font-size: 12px;
}

.tag-a {
  background: rgba(230, 162, 60, 0.1);
  color: var(--lp-amber);
  font-size: 12px;
}

.tag-r {
  background: rgba(224, 92, 122, 0.1);
  color: var(--lp-rose);
  font-size: 12px;
}

.for-section {
  padding: 100px 36px;
  background: var(--lp-bg);
}

.faq-section {
  padding: 100px 36px;
  background: var(--lp-card);
}

.faq-inner .section-h {
  margin-bottom: 32px;
}

.faq-list {
  border-top: 1px solid var(--lp-b);
}

.faq-item {
  border-bottom: 1px solid var(--lp-b);
}

.faq-item summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 0;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(16px, 1.4vw, 18px);
  font-weight: 500;
  cursor: pointer;
  list-style: none;
}

.faq-item summary::-webkit-details-marker {
  display: none;
}

.faq-item summary::after {
  content: '+';
  flex-shrink: 0;
  color: var(--lp-t3);
  font-size: 20px;
  line-height: 1;
}

.faq-item[open] summary::after {
  content: '−';
}

.faq-item p {
  max-width: 680px;
  padding-bottom: 20px;
  color: var(--lp-t2);
  font-family: var(--lp-body);
  font-size: 15.5px;
  line-height: 1.7;
}

.trial-note {
  color: var(--lp-t2);
  font-family: var(--lp-sans);
  font-size: 13px;
}

.trust-panel {
  display: grid;
  grid-template-columns: minmax(300px, 0.82fr) minmax(0, 1.18fr);
  overflow: hidden;
  border: 1px solid var(--lp-b);
  border-radius: var(--lp-rxl);
  background: var(--lp-card);
}

.trust-anchor {
  display: flex;
  min-height: 100%;
  flex-direction: column;
  justify-content: flex-start;
  gap: 34px;
  padding: 34px;
  border-right: 1px solid var(--lp-b);
  background:
    radial-gradient(circle at 18% 12%, rgba(59, 130, 246, 0.11), transparent 38%),
    rgba(255, 255, 255, 0.015);
}

.trust-seal {
  display: grid;
  width: 54px;
  height: 54px;
  place-items: center;
  border: 1px solid rgba(59, 130, 246, 0.24);
  border-radius: 14px;
  background: var(--lp-primary-d);
  color: var(--lp-primary);
}

.trust-seal-icon {
  width: 25px;
  height: 25px;
}

.trust-anchor-title {
  margin-bottom: 18px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(31px, 3.1vw, 45px);
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1.08;
}

.trust-anchor-copy {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: clamp(15px, 1.22vw, 18px);
  font-style: italic;
  font-weight: 300;
  line-height: 1.6;
}

.trust-list {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: minmax(168px, 1fr);
  background:
    radial-gradient(circle at 18% 12%, rgba(59, 130, 246, 0.08), transparent 38%),
    rgba(255, 255, 255, 0.012);
}

.trust-list::before,
.trust-list::after {
  content: '';
  position: absolute;
  z-index: 1;
  pointer-events: none;
  background: var(--lp-b);
}

.trust-list::before {
  top: 66.666%;
  right: 0;
  left: 50%;
  height: 1px;
}

.trust-list::after {
  top: 66.666%;
  bottom: 0;
  left: 50%;
  width: 1px;
}

.trust-item {
  display: flex;
  min-height: 168px;
  flex-direction: column;
  gap: 12px;
  padding: 30px;
  border-left: 1px solid transparent;
  border-top: 1px solid var(--lp-b);
}

.trust-item:nth-child(1),
.trust-item:nth-child(2) {
  border-top: 0;
}

.trust-item:nth-child(2n) {
  border-left-color: var(--lp-b);
}

.trust-icon {
  width: 21px;
  height: 21px;
  flex: 0 0 auto;
  color: var(--lp-primary);
}

.trust-title-row {
  display: flex;
  min-width: 0;
  min-height: 34px;
  align-items: center;
  gap: 10px;
}

.trust-item h3 {
  min-width: 0;
  margin-bottom: 0;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(18px, 1.45vw, 22px);
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.2;
  white-space: nowrap;
}

.trust-item p {
  margin-left: 31px;
  color: var(--lp-t2);
  font-family: var(--lp-body);
  font-size: clamp(14px, 1.08vw, 16px);
  line-height: 1.62;
}

.final-cta {
  position: relative;
  overflow: hidden;
  padding: 122px 36px 136px;
  border-top: 1px solid var(--lp-b);
  background: var(--lp-card);
  text-align: center;
}

.final-cta::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 600px;
  height: 400px;
  background: radial-gradient(ellipse, rgba(59, 130, 246, 0.07) 0%, transparent 65%);
  pointer-events: none;
  transform: translate(-50%, -50%);
}

.final-cta-inner {
  position: relative;
  z-index: 1;
  max-width: 760px;
  margin: 0 auto;
}

.final-cta h2 {
  margin-bottom: 18px;
  color: var(--lp-t1);
  font-family: var(--lp-body);
  font-size: clamp(40px, 5vw, 68px);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1;
  white-space: nowrap;
}

.final-cta h2 em {
  color: #c5deff;
}

.final-cta .sub {
  max-width: 480px;
  margin: 0 auto 36px;
  color: var(--lp-t2);
  font-family: var(--lp-sans);
  font-size: clamp(16px, 1.45vw, 19px);
  font-style: normal;
  font-weight: 400;
  line-height: 1.5;
}

.final-btns {
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-bottom: 0;
}

.final-primary {
  padding: 0 28px;
  min-width: 158px;
  min-height: 54px;
  border-radius: 20px;
  font-family: var(--lp-body);
  font-size: 16px;
  font-weight: 700;
  justify-content: center;
}

.compare-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 158px;
  min-height: 54px;
  padding: 0 22px;
  border: 1px solid var(--lp-bm);
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.035);
  color: var(--lp-t1);
  font-family: var(--lp-sans);
  font-size: 16px;
  font-weight: 600;
  transition: border-color 0.18s, background 0.18s, color 0.18s;
}

.compare-link:hover,
.compare-link:focus-visible {
  border-color: var(--lp-bh);
  background: var(--lp-card2);
  color: var(--lp-t1);
}

.compare-link svg {
  flex: 0 0 auto;
}

.final-coming {
  justify-content: center;
}

.final-coming::before {
  width: 4px;
  height: 4px;
}

.footer {
  padding: 36px;
  border-top: 1px solid var(--lp-b);
  background: var(--lp-bg);
}

.footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.footer-logo {
  color: var(--lp-t2);
  font-size: 16px;
}

.footer-logo .logo-mark {
  width: 24px;
  height: 24px;
  border-radius: 7px;
}

.footer-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
}

.footer-nav a {
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 13px;
}

.footer-nav a:hover,
.footer-nav a:focus-visible {
  color: var(--lp-t2);
}

.footer-r {
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 11.5px;
  text-align: right;
}

.footer-r span {
  display: block;
  margin-top: 3px;
  font-size: 11px;
}

.reveal {
  transition: opacity 0.7s var(--lp-ease), transform 0.7s var(--lp-ease);
}

@media (prefers-reduced-motion: no-preference) {
  .reveal-ready .reveal:not(.in) {
    opacity: 0;
    transform: translateY(20px);
  }
}

.d1 {
  transition-delay: 0.09s;
}

.d2 {
  transition-delay: 0.18s;
}

.d3 {
  transition-delay: 0.27s;
}

.landing-page :focus-visible {
  outline: 2px solid color-mix(in srgb, var(--lp-primary) 70%, white);
  outline-offset: 4px;
}

@media (max-width: 900px) {
  .hero-inner {
    grid-template-columns: 1fr;
    gap: 52px;
  }

  .hero-body {
    max-width: 100%;
  }

  .cta-primary {
    width: 100%;
    max-width: 340px;
    justify-content: center;
  }

  .hero-ph {
    width: min(100%, var(--hero-preview-mobile-width));
    margin-right: auto;
    margin-left: auto;
  }
}

@media (max-width: 860px) {
  .section-split,
  .section-split-reverse {
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 36px;
  }

  .section-split-reverse .section-h,
  .section-split .section-h,
  .section-split .section-sub {
    margin-right: 0;
    margin-left: 0;
    text-align: left;
  }

  .story-section {
    padding: 80px 24px;
  }

  .scatter-tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .scatter-chip,
  .scatter-chip:nth-child(odd) {
    padding: 8px 12px 8px 8px;
    border-radius: 999px;
    transform: none;
  }

  .scatter-chip-icon {
    width: 26px;
    height: 26px;
    border-radius: 999px;
    font-size: 14px;
  }

  .scatter-chip-label {
    font-size: 14px;
  }

  .scatter-chip-note {
    display: none;
  }

  .scatter-lines {
    height: 56px;
    margin-top: 12px;
  }

  .feature-row {
    grid-template-columns: 1fr;
  }

  .feature-desc {
    text-align: left;
  }

  .feature-row.reverse {
    direction: ltr;
  }
}

@media (max-width: 768px) {
  .nav {
    padding: 0 20px;
  }

  .nav-links {
    display: none;
  }

  .nav-logo {
    font-size: 15px;
  }
}

@media (max-width: 980px) {
  .trust-panel {
    grid-template-columns: 1fr;
  }

  .trust-anchor {
    min-height: auto;
    border-right: 0;
    border-bottom: 1px solid var(--lp-b);
  }

  .trust-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .trust-item {
    min-height: 0;
    margin-top: 0 !important;
  }
}

@media (max-width: 760px) {
  .trust-list {
    grid-template-columns: 1fr;
  }

  .trust-list::before,
  .trust-list::after {
    display: none;
  }

  .trust-panel {
    border-radius: 20px;
  }

  .trust-item,
  .trust-item:nth-child(2n) {
    grid-column: auto;
    min-height: 0;
    margin-top: 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    border-top: 1px solid var(--lp-b);
  }

  .trust-item:first-child {
    border-top: 0;
  }
}

@media (max-width: 520px) {
  .nav {
    height: 58px;
    padding: 0 16px;
  }

  .nav-right {
    gap: 8px;
  }

  .nav-signin {
    font-size: 12.5px;
  }

  .btn {
    padding: 7px 12px;
    font-size: 12.5px;
  }

  .hero,
  .timeline-section,
  .features-section,
  .for-section,
  .faq-section,
  .final-cta,
  .footer {
    padding-right: 20px;
    padding-left: 20px;
  }

  .hero {
    padding-top: 94px;
    padding-bottom: 56px;
  }

  .hero-h1 {
    font-size: clamp(38px, 11vw, 52px);
  }

  .feature-title-row {
    grid-template-columns: 1fr;
    align-items: start;
    gap: 8px;
  }

  .feature-tag {
    justify-self: start;
  }

  .final-btns {
    flex-direction: column;
    align-items: stretch;
  }

  .ph-wide {
    height: 280px;
  }

  .trust-anchor,
  .trust-item {
    padding: 24px;
  }

  .final-cta h2 {
    white-space: normal;
  }

  .footer-inner {
    align-items: flex-start;
    flex-direction: column;
  }

  .footer-r {
    text-align: left;
  }
}

@media (prefers-reduced-motion: reduce) {
  .landing-page *,
  .landing-page *::before,
  .landing-page *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
    transition-duration: 0.001ms !important;
  }
}
</style>
