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
const heroDescription = [
  'Memories, photos, journal and habits, together and private,',
  "with your life's best moments on one beautiful timeline."
]
const siteDescription = heroDescription.join(' ')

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

let revealObserver: IntersectionObserver | null = null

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

// Hero backdrop: a life in weeks, as a faint dot grid (one dot per 20px cell, centred on the page). Lit days are
// placed pseudo-randomly from a fixed seed, so SSR and hydration match: horizontal runs, vertical runs and single
// days in roughly equal numbers. Runs light day by day; singles glow at staggered offsets.
const HERO_DAY_TONES = ['blue', 'amber', 'rose', 'teal']
const HERO_DAYS_PER_KIND = 16

const buildHeroDays = () => {
  let seed = 20261029
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
  const taken = new Set<string>()
  // Keeps lit days off the headline, subhead and CTA (cells within 14 of centre, rows 6–34): the headline can
  // start at 128px on short phones, and row 5 (110px, plus glow) stays clear of it.
  const free = (k: number, j: number) => {
    if (Math.abs(k) <= 14 && j >= 6 && j <= 34) return false
    for (let dk = -1; dk <= 1; dk += 1) for (let dj = -1; dj <= 1; dj += 1) if (taken.has(`${k + dk}:${j + dj}`)) return false
    return true
  }
  const days: { key: string, toneClass: string[], style: Record<string, string> }[] = []
  let group = 0

  for (const kind of ['row', 'column', 'single'] as const) {
    let placed = 0
    while (placed < HERO_DAYS_PER_KIND) {
      // The first group of each kind sits above the headline near the centre, so phones see it too.
      const nearTop = placed === 0
      const length = kind === 'single' ? 1 : Math.min((nearTop ? 3 : 3 + Math.floor(random() * 4)), HERO_DAYS_PER_KIND - placed)
      const k = nearTop
        ? Math.floor(random() * (17 - (kind === 'row' ? length - 1 : 0))) - 8
        : Math.floor(random() * 77) - 38
      const j = nearTop
        ? 3 + Math.floor(random() * (3 - (kind === 'column' ? length - 1 : 0)))
        : 4 + Math.floor(random() * 40)
      const cells = Array.from({ length }, (_, step): [number, number] => kind === 'column' ? [k, j + step] : [k + step, j])
      if (!cells.every(([ck, cj]) => free(ck, cj))) continue
      const tone = HERO_DAY_TONES[Math.floor(random() * HERO_DAY_TONES.length)]
      const start = kind === 'single' ? random() * 6 : (group % 8) * 1.25
      cells.forEach(([ck, cj], step) => {
        taken.add(`${ck}:${cj}`)
        days.push({
          key: `${ck}:${cj}`,
          toneClass: [`tone-${tone}`, kind === 'single' ? 'day-single' : 'day-run'],
          style: { left: `calc(50% + ${ck * 20}px)`, top: `${10 + cj * 20}px`, animationDelay: `${(start + step * 0.16).toFixed(2)}s` }
        })
      })
      placed += length
      group += 1
    }
  }
  return days
}
const heroDays = buildHeroDays()

// "One home" section: the same four moments twice. Left, scattered across other apps, each drawn in that app's
// own look; right, kept on a story timeline drawn like My Story. Each fragment shares a photo or a name with
// exactly one card. Photos are licensed demo images (design/landing/photos/manifest.json); the rest is fictional.
const rollPhotos = ['coast-move', 'sunday-market', 'lisbon', 'sourdough', 'autumn-walk', 'kyoto']
  .map(slot => `/landing/fragments/roll-${slot}.webp`)
// Chronological, in the DOM too; CSS alternates memories either side of the spine, as in the app.
const storyPhases = [
  {
    title: 'By the sea',
    dates: 'Mar 2020 – Apr 2022',
    toneClass: 'tone-teal',
    memories: [
      { title: 'Moving to the coast', date: 'Aug 2020', photo: '/landing/fragments/coast-move.webp' },
      { title: 'A week in Lisbon', date: 'Apr 2021', photo: '/landing/fragments/lisbon.webp' }
    ]
  },
  {
    title: 'Home with Sam',
    dates: 'May 2022 – now',
    toneClass: 'tone-rose',
    memories: [
      { title: 'Pepper\'s first beach', date: 'Jun 2024', photo: '/landing/fragments/pepper-beach.webp' },
      { title: 'First marathon', date: 'Oct 2025', achievement: true }
    ]
  }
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
    desc: 'Speak or type a few moments, review them, and your first chapters are in place.',
    preview: 'First timeline, from a few spoken memories'
  },
  {
    id: 'today',
    numeral: 'IV',
    chapter: 'Keep',
    title: 'Keep',
    accent: 'today.',
    desc: 'A line, a photo, how the day felt. Save the days worth keeping to your story.',
    preview: 'A journal day, saved to the story'
  },
  {
    id: 'rediscover',
    numeral: 'V',
    chapter: 'Rediscover',
    title: 'Rediscover',
    accent: 'what mattered.',
    desc: 'Memories from a year ago, or the day a chapter began, return on ordinary days.',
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

// Claims must match docs/legal-launch.md: privacy is server-side, so never imply end-to-end encryption.
const privacyPledges = [
  { icon: 'i-solar-lock-keyhole-minimalistic-line-duotone', title: 'Only you can see it.', desc: 'Your journal, memories, habits and timeline are private to your account.' },
  { icon: 'i-solar-forbidden-circle-line-duotone', title: 'No ads. No training.', desc: 'Your entries and photos are never sold, used for ads or used to train models.' },
  { icon: 'i-solar-link-broken-line-duotone', title: 'No public links.', desc: 'Photos and videos open through temporary links, never public ones.' },
  { icon: 'i-solar-export-line-duotone', title: 'Yours to take.', desc: 'Export everything, or delete your account, whenever you choose.' },
  { icon: 'i-solar-hand-stars-line-duotone', title: 'AI only if you choose.', desc: 'AI features are opt-in and process only what they need.' }
]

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

onMounted(() => {
  routeNativeLaunch()
  handleScroll()
  window.addEventListener('scroll', handleScroll, { passive: true })
  setupRevealObserver()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  revealObserver?.disconnect()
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
        <div class="days" aria-hidden="true">
          <i v-for="day in heroDays" :key="day.key" :class="day.toneClass" :style="day.style" />
        </div>
        <div class="hero-copy">
          <h1 class="hero-title reveal">Keep your days.<br><span class="accent">See your story.</span></h1>
          <p class="hero-sub reveal d1">
            <span v-for="line in heroDescription" :key="line">{{ line }} </span>
          </p>
          <div class="hero-actions reveal d2">
            <NuxtLink to="/login?tab=signup" class="btn-solid">Start your free trial</NuxtLink>
            <p class="fine">{{ trialNote }}</p>
            <!-- Native app routing on phones is pending until the store listings are live (T0044). -->
            <p class="fine hero-platforms">
              <UIcon name="i-simple-icons-apple" aria-hidden="true" />
              <span>iPhone and</span>
              <UIcon name="i-simple-icons-android" aria-hidden="true" />
              <span>Android coming soon</span>
            </p>
          </div>
        </div>
        <figure class="hero-visual reveal d2">
          <img :src="heroPreview.src" :alt="heroPreview.alt" :width="heroPreview.width" :height="heroPreview.height" fetchpriority="high">
        </figure>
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
          <p class="lede lede-home reveal d1">
            <span>Photos in one app, notes in another, milestones nowhere at all.</span>
            <span>All My Days keeps them as one coherent story.</span>
          </p>

          <div class="gather reveal d2">
            <div class="gather-side">
              <p class="gather-label">
                <UIcon name="i-solar-widget-4-line-duotone" class="gather-icon" aria-hidden="true" />Scattered across apps
              </p>
              <div class="scatter" aria-hidden="true">
                <!-- Photos: the most of everything, the least sorted; behind the rest, a little out of focus. -->
                <div class="frag frag-roll">
                  <div class="roll-grid">
                    <img v-for="src in rollPhotos" :key="src" :src="src" alt="" width="96" height="96" loading="lazy">
                  </div>
                  <p class="roll-meta">Recents · 12,408</p>
                </div>
                <div class="frag frag-chat">
                  <img src="/landing/fragments/coast-move.webp" alt="" width="200" height="120" loading="lazy">
                  <p class="chat-bubble">we got the cottage by the harbour!!</p>
                  <p class="chat-time">Sat 8 Aug 2020 · Delivered</p>
                </div>
                <div class="frag frag-note">
                  <p class="note-title">Lisbon</p>
                  <p class="note-body">tram 28 → café by the stop<br>pastéis every morning!!</p>
                  <p class="note-time">9/4/21, 08:14</p>
                </div>
                <div class="frag frag-notif">
                  <span class="notif-app"><UIcon name="i-solar-gallery-wide-bold" /></span>
                  <div class="notif-text">
                    <p class="notif-head"><b>Photos</b><span>now</span></p>
                    <p>Pepper's first beach · June 2024</p>
                  </div>
                  <img src="/landing/fragments/pepper-beach.webp" alt="" width="40" height="40" loading="lazy">
                </div>
                <div class="frag frag-run">
                  <p class="run-kind">Outdoor run</p>
                  <p class="run-distance">42.2<small>km</small></p>
                  <svg class="run-route" viewBox="0 0 120 36"><path d="M3 28 C 18 6, 32 34, 50 18 S 82 4, 94 20 S 112 32, 117 10" /></svg>
                  <p class="run-meta">4:12:36 · 19 Oct 2025</p>
                </div>
              </div>
            </div>

            <div class="gather-arrow" aria-hidden="true">
              <UIcon name="i-solar-arrow-right-linear" />
            </div>

            <div class="gather-side">
              <p class="gather-label">
                <Logo class="gather-logo" />Kept as one story
              </p>
              <ol class="story" aria-label="Example: the same moments on a story timeline">
                <li v-for="phase in storyPhases" :key="phase.title" class="story-phase" :class="phase.toneClass">
                  <div class="phase-card">
                    <p class="phase-title">{{ phase.title }}</p>
                    <p class="story-date">{{ phase.dates }}</p>
                  </div>
                  <i class="story-spine" aria-hidden="true" />
                  <ol class="story-memories">
                    <li
                      v-for="(memory, index) in phase.memories"
                      :key="memory.title"
                      class="memory-card"
                      :class="index % 2 ? 'story-right' : 'story-left'"
                      :style="{ gridRow: `${index + 1} / span ${index === phase.memories.length - 1 ? 1 : 2}` }"
                    >
                      <img v-if="memory.photo" :src="memory.photo" alt="" width="240" height="72" loading="lazy">
                      <div class="memory-body">
                        <p class="memory-head">
                          <span class="memory-name">
                            <UIcon v-if="memory.achievement" name="i-noto-sports-medal" class="memory-medal" aria-hidden="true" />
                            {{ memory.title }}
                          </span>
                          <span class="story-date">{{ memory.date }}</span>
                        </p>
                      </div>
                    </li>
                  </ol>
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
        <div class="wrap">
          <div class="privacy-mark reveal" aria-hidden="true">
            <UIcon name="i-solar-shield-keyhole-line-duotone" />
          </div>
          <h2 class="title title-xl reveal">Private <span class="accent">by design.</span></h2>
          <p class="lede reveal d1">A record of your life deserves the care you would give a diary in a drawer.</p>
          <ul class="pledges reveal d2">
            <li v-for="item in privacyPledges" :key="item.title">
              <UIcon :name="item.icon" class="pledge-icon" aria-hidden="true" />
              <p class="pledge-title">{{ item.title }}</p>
              <p class="pledge-desc">{{ item.desc }}</p>
            </li>
          </ul>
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
/* Invariants: dark only (page colorMode); two faces (Outfit display, Source Sans 3 text), except the section II
   fragments, which borrow other apps' system and serif faces on purpose; the brand name is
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
.tone-teal { --tone: var(--lp-teal); }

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
  height: 30px;
}

.brand-word {
  height: 18px;
}

/* Navigation */
.nav {
  position: fixed;
  inset: 0 0 auto;
  z-index: 400;
  display: flex;
  height: 74px;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 0 calc(var(--lp-gutter) / 2);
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

/* A life in weeks: faint cells centred on the page, a few lit days and chapters, fading out from the headline. */
.days {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: radial-gradient(circle, rgba(255, 255, 255, 0.11) 1px, transparent 1.5px);
  background-position: 50% 0;
  background-size: 20px 20px;
  -webkit-mask-image: radial-gradient(ellipse 72% 62% at 50% 30%, #000 20%, transparent 88%);
  mask-image: radial-gradient(ellipse 72% 62% at 50% 30%, #000 20%, transparent 88%);
}

.days i {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--tone);
  box-shadow: 0 0 12px color-mix(in srgb, var(--tone) 55%, transparent);
  opacity: 0.8;
  transform: translate(-50%, -50%);
  animation: day-run 10s ease-in-out infinite both;
}

.days i.day-single {
  animation-name: day-single;
  animation-duration: 6s;
}

/* Hero backdrop motion runs regardless of reduced motion (owner, 2026-10-29); reveals still honour it.
   Opacity and transform only, so it stays on the compositor. */
@keyframes day-run {
  0%, 100% { opacity: 0.04; transform: translate(-50%, -50%) scale(0.6); }
  8% { opacity: 1; transform: translate(-50%, -50%) scale(1.5); }
  18%, 58% { opacity: 0.9; transform: translate(-50%, -50%) scale(1); }
}

@keyframes day-single {
  0%, 100% { opacity: 0.08; transform: translate(-50%, -50%) scale(0.6); }
  45% { opacity: 1; transform: translate(-50%, -50%) scale(1.6); }
  60% { opacity: 0.9; transform: translate(-50%, -50%) scale(1.2); }
}

.hero-copy,
.hero-visual {
  position: relative;
  z-index: 1;
}

.hero-copy {
  width: min(100%, 680px);
}

.hero-title {
  font-family: var(--lp-display);
  font-size: clamp(40px, 6.4vw, 79px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 1.02;
}

.hero-sub {
  margin: 28px auto 0;
  color: var(--lp-t2);
  font-size: clamp(18px, 1.6vw, 21px);
  line-height: 1.5;
}

.hero-sub span {
  display: block;
}

.hero-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  margin-top: 72px;
}

.hero-visual {
  width: min(100%, 1040px);
  margin: clamp(56px, 8vw, 96px) 0 0;
}

/* Light rising behind the product: cool from the accent, a little warmth to one side. */
.hero-visual::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: -10% 2% 35%;
  background:
    radial-gradient(closest-side, rgba(59, 130, 246, 0.3), transparent),
    radial-gradient(40% 55% at 72% 62%, rgba(230, 162, 60, 0.12), transparent);
  filter: blur(48px);
  pointer-events: none;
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
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: -8px;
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

.lede-home {
  max-width: 70ch;
}

.lede-home span {
  display: block;
}

.title-xl,
.closing-title {
  font-size: clamp(38px, 5.6vw, 72px);
  letter-spacing: -0.035em;
  line-height: 1.04;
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
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: start;
  gap: clamp(20px, 3vw, 44px);
  margin-top: clamp(56px, 8vw, 96px);
}

.gather-label {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--lp-line);
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 13px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

/* Scattered: every fragment speaks another app's language (its own face, colour, corners, date format) and
   none share an edge, a baseline or an angle. Only the photos and names tie each one to its card opposite. */
.gather-icon {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: var(--lp-t1);
}

.gather-logo {
  width: auto;
  height: 20px;
  flex-shrink: 0;
}

/* The turn from scattered to kept: one accent mark between the halves, pointing down once they stack. */
.gather-arrow {
  display: grid;
  width: 52px;
  height: 52px;
  align-self: center;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--lp-accent-text) 35%, transparent);
  border-radius: 50%;
  background: rgba(59, 130, 246, 0.1);
  box-shadow: 0 0 40px rgba(59, 130, 246, 0.2);
  color: var(--lp-accent-text);
  font-size: 24px;
}

.scatter {
  position: relative;
  height: 470px;
  --sys: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.frag {
  position: absolute;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
}

.frag-roll {
  z-index: 1;
  top: 6px;
  left: 0;
  width: 200px;
  padding: 6px 6px 8px;
  border-radius: 10px;
  background: #1c1c1e;
  filter: blur(0.6px) brightness(0.72);
  transform: rotate(-7deg);
}

.roll-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 2px;
}

.roll-grid img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
}

.roll-meta {
  margin-top: 6px;
  color: #8e8e93;
  font-family: var(--sys);
  font-size: 11px;
}

.frag-chat {
  z-index: 3;
  top: 0;
  right: 3%;
  display: flex;
  width: 210px;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  box-shadow: none;
  transform: rotate(3.5deg);
}

.frag-chat img {
  width: 170px;
  height: 104px;
  border-radius: 18px;
  object-fit: cover;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5);
}

.chat-bubble {
  padding: 8px 13px;
  border-radius: 18px 18px 4px 18px;
  background: #2f9e5a;
  color: #fff;
  font-family: var(--sys);
  font-size: 14px;
  line-height: 1.3;
}

.chat-time {
  color: #8e8e93;
  font-family: var(--sys);
  font-size: 10.5px;
}

/* Notes: ruled paper, a serif hand, the only light surface on the page. */
.frag-note {
  z-index: 4;
  top: 186px;
  left: 14%;
  width: 196px;
  padding: 12px 14px 10px;
  border-radius: 4px;
  background:
    repeating-linear-gradient(transparent 0 21px, rgba(120, 100, 40, 0.18) 21px 22px) 0 34px / 100% calc(100% - 44px) no-repeat,
    #ebe1b9;
  color: #3b3320;
  transform: rotate(-2.5deg);
}

.note-title {
  font-family: ui-serif, Georgia, serif;
  font-size: 17px;
  font-weight: 700;
}

.note-body {
  margin-top: 6px;
  font-family: ui-serif, Georgia, serif;
  font-size: 14px;
  line-height: 22px;
}

.note-time {
  margin-top: 6px;
  color: #8a7c55;
  font-family: var(--sys);
  font-size: 10.5px;
}

/* A lock-screen notification: frosted, system type, its own app icon. */
.frag-notif {
  z-index: 5;
  top: 300px;
  right: 0;
  display: flex;
  width: 304px;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 20px;
  background: rgba(64, 64, 70, 0.9);
  color: #f2f2f7;
  font-family: var(--sys);
  font-size: 13px;
  line-height: 1.3;
  backdrop-filter: blur(12px);
  transform: rotate(1.5deg);
}

.notif-app {
  display: grid;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  place-items: center;
  border-radius: 7px;
  background: linear-gradient(140deg, #f9d46a, #f0675a 55%, #8e6cf0);
  color: #fff;
  font-size: 16px;
}

.notif-text {
  min-width: 0;
  flex: 1;
}

.notif-head {
  display: flex;
  justify-content: space-between;
  color: #c7c7cc;
  font-size: 11.5px;
}

.notif-head b {
  color: #f2f2f7;
  font-weight: 600;
}

.frag-notif img {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  object-fit: cover;
}

/* A workout summary: black, lime numerals, a route line. */
.frag-run {
  z-index: 2;
  bottom: 0;
  left: 0;
  width: 196px;
  padding: 14px 16px 12px;
  border-radius: 24px;
  background: #050505;
  border: 1px solid #1f1f1f;
  transform: rotate(-4deg);
}

.run-kind {
  color: #8e8e93;
  font-family: var(--sys);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.run-distance {
  color: #c6f432;
  font-family: var(--lp-display);
  font-size: 40px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
  line-height: 1.05;
}

.run-distance small {
  margin-left: 3px;
  font-size: 15px;
  font-weight: 500;
}

.run-route {
  display: block;
  width: 100%;
  height: 30px;
  margin: 6px 0 4px;
  fill: none;
  stroke: #c6f432;
  stroke-linecap: round;
  stroke-width: 2.5;
  opacity: 0.75;
}

.run-meta {
  color: #8e8e93;
  font-family: var(--sys);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.story {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* One phase: its card across the spine, then its memories alternating either side, as in My Story. */
.story-phase {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 28px minmax(0, 1fr);
  grid-template-rows: auto 1fr;
}

.story-spine {
  grid-column: 2;
  grid-row: 1 / 3;
  justify-self: center;
  width: 3px;
  background: color-mix(in srgb, var(--tone) 70%, transparent);
}

.story-phase:first-child .story-spine {
  border-radius: 3px 3px 0 0;
}

.story-phase:last-child .story-spine {
  border-radius: 0 0 3px 3px;
}

.phase-card {
  z-index: 1;
  grid-column: 1 / -1;
  grid-row: 1;
  justify-self: center;
  margin: 0 0 16px;
  padding: 10px 22px;
  border: 1px solid color-mix(in srgb, var(--tone) 40%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--tone) 20%, #141418);
  text-align: center;
}

.story-phase + .story-phase .phase-card {
  margin-top: 4px;
}

.phase-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.story-date {
  color: rgba(255, 255, 255, 0.62);
  font-family: var(--lp-display);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  white-space: nowrap;
}

.phase-card .story-date {
  margin-top: 4px;
}

/* Each memory spans two rows starting one row after the previous, so the two sides interleave like a zigzag. */
.story-memories {
  display: grid;
  grid-column: 1 / -1;
  grid-row: 2;
  grid-template-columns: minmax(0, 1fr) 28px minmax(0, 1fr);
  row-gap: 7px;
  align-items: start;
  margin: 0;
  padding: 0 0 20px;
  list-style: none;
}

.story-left { grid-column: 1; }
.story-right { grid-column: 3; margin-top: 40px; }

.memory-card {
  position: relative;
  border: 1px solid color-mix(in srgb, var(--tone) 30%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--tone) 24%, #141418);
}

/* The ring where the memory meets the spine. */
.memory-card::after {
  content: '';
  position: absolute;
  top: 18px;
  width: 11px;
  height: 11px;
  border: 2px solid var(--tone);
  border-radius: 50%;
  background: var(--lp-bg);
}

.memory-card.story-left::after { right: -20px; }
.memory-card.story-right::after { left: -20px; }

.memory-card img {
  display: block;
  width: 100%;
  height: 72px;
  border-radius: 13px 13px 0 0;
  object-fit: cover;
}

.memory-body {
  padding: 10px 12px 12px;
}

.memory-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 10px;
}

.memory-name {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.25;
}

.memory-medal {
  width: 1em;
  height: 1em;
  margin-right: 3px;
  vertical-align: -0.12em;
}

/* III–V · scenes: copy and product side by side, alternating. */
/* Equal halves, so the alternating scenes mirror each other exactly. */
.scene {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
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

.scene .accent {
  white-space: nowrap;
}

/* Privacy: one mark, one large statement, then a strip of five pledges. */
.pledges {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin: clamp(56px, 8vw, 96px) 0 0;
  padding: 0;
  border-top: 1px solid var(--lp-line);
  list-style: none;
}

.pledges li {
  padding: 30px 22px 0;
  border-left: 1px solid var(--lp-line);
}

.pledges li:first-child {
  padding-left: 0;
  border-left: 0;
}

.pledges li:last-child {
  padding-right: 0;
}

.privacy-mark {
  display: grid;
  width: 88px;
  height: 88px;
  margin: 0 auto 32px;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--lp-accent-text) 30%, transparent);
  border-radius: 26px;
  background: radial-gradient(circle at 50% 30%, rgba(59, 130, 246, 0.22), rgba(59, 130, 246, 0.04) 70%);
  box-shadow: 0 0 60px rgba(59, 130, 246, 0.18);
  color: var(--lp-accent-text);
  font-size: 48px;
}

.pledge-icon {
  display: block;
  width: 30px;
  height: 30px;
  margin-bottom: 20px;
  color: var(--lp-accent-text);
}

.pledge-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 22px;
  font-weight: 500;
  line-height: 1.25;
  text-wrap: balance;
}

.pledge-desc {
  margin-top: 10px;
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.55;
}

/* Questions: a list, not cards. */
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
  font-weight: 500;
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
  .scene {
    grid-template-columns: 1fr;
  }

  .gather-arrow {
    justify-self: center;
    transform: rotate(90deg);
  }

  .pledges {
    grid-template-columns: 1fr;
  }

  .pledges li,
  .pledges li:first-child {
    display: grid;
    grid-template-columns: 30px minmax(0, 2fr) minmax(0, 3fr);
    gap: 22px;
    padding: 24px 0;
    border-bottom: 1px solid var(--lp-line);
    border-left: 0;
  }

  .pledge-icon {
    margin: 0;
  }

  .pledge-desc {
    margin-top: 0;
  }

  .scene.flip .scene-copy {
    order: 0;
  }

  .scatter {
    max-width: 480px;
    margin: 0 auto;
  }
}

@media (max-width: 720px) {
  .nav-links {
    display: none;
  }

  .pledges li,
  .pledges li:first-child {
    grid-template-columns: 30px minmax(0, 1fr);
    row-gap: 6px;
  }

  .pledge-desc {
    grid-column: 2;
  }
}

@media (max-width: 520px) {
  .nav {
    height: 67px;
  }

  .nav-actions {
    gap: 12px;
  }

  .brand-word {
    display: none;
  }

  .scatter {
    height: 540px;
  }

  .frag-roll { width: 158px; }
  .frag-chat { width: 176px; }
  .frag-chat img { width: 140px; height: 86px; }
  .frag-note { top: 176px; left: 4%; width: 176px; }
  .frag-notif { top: 318px; width: 262px; }
  .frag-run { width: 172px; }
}
</style>
