<script setup lang="ts">
definePageMeta({ layout: false, ssr: true })

useHead({
  title: 'All My Days — Your private life archive',
  meta: [
    { name: 'description', content: 'Log your mood, tick a habit, write one line — in under 20 seconds. All My Days turns daily moments into a private visual archive that gets better over time.' },
    { property: 'og:title', content: 'All My Days — Your private life archive' },
    { property: 'og:description', content: 'For people who believe their days are worth remembering. A private archive for everything worth keeping.' },
    { property: 'og:type', content: 'website' }
  ]
})

const isScrolled = ref(false)
const starsCanvas = ref<HTMLCanvasElement | null>(null)
const pageEl = ref<HTMLElement | null>(null)

let starFrameId: number | null = null
let lastStarFrameTime = 0
let heroStarSeed = 230617

type Star = {
  x: number; y: number; r: number; speed: number
  opacity: number; glow: number; drift: number
  driftRate: number; twinkleRate: number; phase: number
}
let stars: Star[] = []

const seededRandom = () => {
  heroStarSeed = (heroStarSeed * 1664525 + 1013904223) >>> 0
  return heroStarSeed / 4294967296
}

const makeStar = (w: number, h: number, below = false): Star => {
  const d = seededRandom() < 0.45 ? 0 : seededRandom() < 0.75 ? 1 : 2
  return {
    x: seededRandom() * w,
    y: below ? h + seededRandom() * h * 0.3 : seededRandom() * h,
    r: d === 0 ? 0.6 + seededRandom() * 0.4 : d === 1 ? 0.9 + seededRandom() * 0.7 : 1.3 + seededRandom() * 1.1,
    speed: d === 0 ? 3.5 + seededRandom() * 2 : d === 1 ? 5.5 + seededRandom() * 3 : 8 + seededRandom() * 5,
    opacity: d === 0 ? 0.1 + seededRandom() * 0.12 : d === 1 ? 0.2 + seededRandom() * 0.2 : 0.35 + seededRandom() * 0.3,
    glow: d === 0 ? 2 + seededRandom() * 3 : d === 1 ? 4 + seededRandom() * 6 : 8 + seededRandom() * 12,
    drift: d === 0 ? 2 + seededRandom() * 2 : d === 1 ? 3 + seededRandom() * 5 : 6 + seededRandom() * 9,
    driftRate: 0.18 + seededRandom() * 0.4,
    twinkleRate: 0.6 + seededRandom() * 1.8,
    phase: seededRandom() * Math.PI * 2
  }
}

const resizeCanvas = () => {
  const c = starsCanvas.value
  const ctx = c?.getContext('2d')
  if (!c || !ctx) return false
  const rect = c.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false
  const ratio = window.devicePixelRatio || 1
  c.width = Math.floor(rect.width * ratio)
  c.height = Math.floor(rect.height * ratio)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  heroStarSeed = 230617
  stars = Array.from({ length: 88 }, () => makeStar(rect.width, rect.height))
  return true
}

const paintStars = (t: number) => {
  const c = starsCanvas.value
  const ctx = c?.getContext('2d')
  if (!c || !ctx) return
  const rect = c.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const dt = lastStarFrameTime === 0 ? 0 : Math.min(0.05, (t - lastStarFrameTime) / 1000)
  ctx.clearRect(0, 0, rect.width, rect.height)
  stars.forEach((s, i) => {
    s.y -= s.speed * dt
    if (s.y < -s.r - s.glow) { stars[i] = makeStar(rect.width, rect.height, true); return }
    const wave = (Math.sin(t * 0.001 * s.twinkleRate + s.phase) + 1) / 2
    const sx = s.x + Math.sin(t * 0.001 * s.driftRate + s.phase) * s.drift
    const op = s.opacity * (0.5 + wave * 0.6)
    const gl = s.glow * (0.5 + wave * 1.0)
    ctx.save()
    ctx.shadowBlur = gl
    ctx.shadowColor = `rgba(255,255,255,${Math.min(0.9, op + 0.2)})`
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, op)})`
    ctx.beginPath()
    ctx.arc(sx, s.y, s.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  })
  lastStarFrameTime = t
}

const tick = (t: number) => { paintStars(t); starFrameId = requestAnimationFrame(tick) }

const startStars = () => {
  if (starFrameId !== null) cancelAnimationFrame(starFrameId)
  lastStarFrameTime = 0
  if (resizeCanvas()) starFrameId = requestAnimationFrame(tick)
}

let revealObs: IntersectionObserver | null = null

onMounted(async () => {
  window.addEventListener('scroll', () => { isScrolled.value = window.scrollY > 10 }, { passive: true })
  window.addEventListener('resize', startStars, { passive: true })
  await nextTick()
  startStars()

  if ('IntersectionObserver' in window) {
    revealObs = new IntersectionObserver(
      (entries) => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revealObs?.unobserve(e.target) } }),
      { threshold: 0.06, rootMargin: '0px 0px -32px 0px' }
    )
    pageEl.value?.querySelectorAll('.reveal').forEach(el => revealObs?.observe(el))
  } else {
    pageEl.value?.querySelectorAll('.reveal').forEach(el => el.classList.add('in'))
  }
})

onBeforeUnmount(() => {
  if (starFrameId !== null) cancelAnimationFrame(starFrameId)
  revealObs?.disconnect()
})

const privacyItems = [
  { icon: 'i-lucide-lock-keyhole', title: 'Private by default', body: 'Your journal, habits, memories, and timeline are visible only to you. Always.' },
  { icon: 'i-lucide-database-backup', title: 'Your data is yours', body: 'Export everything, delete your account, and leave — no lock-in.' },
  { icon: 'i-lucide-badge-x', title: 'No ads, ever', body: 'Your entries are never sold, used for targeting, or used to train AI models.' },
  { icon: 'i-lucide-sparkles', title: 'Optional AI', body: 'AI features are opt-in. We never train on your personal data.' },
]
</script>

<template>
  <div ref="pageEl" class="lp">

    <!-- ── NAV ─────────────────────────────────────────────────────── -->
    <nav class="nav" :class="{ scrolled: isScrolled }" aria-label="Primary navigation">
      <NuxtLink to="/" class="nav-brand" aria-label="All My Days home">
        <img src="/icon-192.png" alt="" width="32" height="32" class="nav-logo-img" aria-hidden="true">
        <span>All My Days</span>
      </NuxtLink>

      <div class="nav-links">
        <NuxtLink to="#features">Features</NuxtLink>
        <NuxtLink to="#privacy">Privacy</NuxtLink>
        <NuxtLink to="/pricing">Pricing</NuxtLink>
      </div>

      <div class="nav-actions">
        <NuxtLink to="/login" class="nav-signin">Sign in</NuxtLink>
        <NuxtLink to="/login?tab=signup" class="nav-cta">
          Start Free
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </NuxtLink>
      </div>
    </nav>

    <main>

      <!-- ── HERO ───────────────────────────────────────────────────── -->
      <section class="hero">
        <canvas ref="starsCanvas" class="hero-stars" aria-hidden="true"/>

        <!-- Ambient glow -->
        <div class="hero-glow" aria-hidden="true"/>

        <div class="hero-inner">
          <!-- Left: copy -->
          <div class="hero-copy">
            <p class="hero-eyebrow reveal">Private life archive</p>
            <h1 class="hero-h1 reveal">
              You're already living<br>
              <em>a remarkable story.</em><br>
              You just can't see it yet.
            </h1>
            <p class="hero-body reveal d1">
              Log your mood, tick a habit, write one line —<br class="br-d">
              in under 20 seconds. Watch your days become<br class="br-d">
              a story you can actually revisit.
            </p>
            <p class="hero-tribe reveal d1">For people who believe their days are worth remembering.</p>

            <div class="hero-cta-row reveal d2">
              <NuxtLink to="/login?tab=signup" class="btn-primary">
                Start Free
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
              </NuxtLink>
              <NuxtLink to="/pricing" class="btn-ghost">See pricing</NuxtLink>
            </div>

            <div class="hero-apps reveal d2">
              <a href="#" class="app-pill" aria-disabled="true" @click.prevent>
                <svg class="app-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>
                iOS
              </a>
              <a href="#" class="app-pill" aria-disabled="true" @click.prevent>
                <svg class="app-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.18 23.76c.33.18.7.2 1.06.04l12.26-6.89-2.54-2.54-10.78 9.39zM.32 1.5C.12 1.85 0 2.28 0 2.78v18.44c0 .5.12.92.33 1.27L12.18 11 .32 1.5zM20.49 10.28l-2.76-1.55-2.84 2.83 2.84 2.83 2.78-1.56c.79-.45.79-1.55-.02-2.55zM4.24.21L16.5 7.1l-2.54 2.54L4.24.21z"/></svg>
                Android
              </a>
              <span class="apps-soon">macOS &amp; Windows coming soon</span>
            </div>
          </div>

          <!-- Right: screenshot placeholder -->
          <div class="hero-visual reveal d1" aria-hidden="true">
            <div class="screenshot-ph hero-ph">
              <span>App screenshot</span>
            </div>
            <!-- Floating memory badge -->
            <div class="float-badge float-memory">
              <div class="float-badge-dot"></div>
              <div>
                <div class="float-title">From 1 year ago</div>
                <div class="float-sub">A memory resurfaced</div>
              </div>
            </div>
            <!-- Floating streak badge -->
            <div class="float-badge float-streak">
              <div class="streak-num">47</div>
              <div class="streak-label">day streak 🔥</div>
            </div>
          </div>
        </div>
      </section>

      <!-- ── CONVERGENCE ─────────────────────────────────────────────
           "You already have the tools. We're where they become a story."
      ──────────────────────────────────────────────────────────────── -->
      <section class="converge">
        <div class="converge-inner">
          <div class="converge-copy reveal">
            <h2>You already have a camera roll,<br>a notes app, and a habit tracker.</h2>
            <p>Those tools capture. <strong>All My Days is where they become a story.</strong></p>
          </div>

          <div class="converge-diagram reveal d1" aria-hidden="true">
            <!-- Scattered inputs -->
            <div class="fragment-grid">
              <div class="fragment">
                <UIcon name="i-lucide-image" class="frag-icon"/>
                <span>Camera roll</span>
              </div>
              <div class="fragment">
                <UIcon name="i-lucide-notebook-pen" class="frag-icon"/>
                <span>Notes</span>
              </div>
              <div class="fragment">
                <UIcon name="i-lucide-check-circle-2" class="frag-icon"/>
                <span>Habit app</span>
              </div>
              <div class="fragment">
                <UIcon name="i-lucide-heart" class="frag-icon"/>
                <span>Mood</span>
              </div>
              <div class="fragment">
                <UIcon name="i-lucide-milestone" class="frag-icon"/>
                <span>Milestones</span>
              </div>
            </div>

            <!-- Arrow -->
            <div class="converge-arrow">
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none"><path d="M20 4v28M12 26l8 8 8-8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </div>

            <!-- Result -->
            <div class="converge-result">
              <UIcon name="i-lucide-calendar-heart" class="result-icon"/>
              <span>All My Days</span>
              <span class="result-tag">Your private archive</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ── FEATURES ────────────────────────────────────────────────
           Order: Resurfacing (paid seed) → Dashboard → Journal → Habits
      ──────────────────────────────────────────────────────────────── -->
      <section id="features" class="features">
        <div class="features-inner">

          <div class="features-intro reveal">
            <h2>Everything you need.<br><em>Nothing you don't.</em></h2>
            <p>A calm, intentional tool — not another productivity system.</p>
          </div>

          <!-- Feature 1: Resurfacing (lead with the paid hook) -->
          <div class="feat reveal">
            <div class="feat-copy">
              <span class="feat-tag tag-rose">From Your Journey</span>
              <h3>Rediscover what<br><em>mattered.</em></h3>
              <p>
                Resurfaces journal entries, habit milestones, and memories
                exactly when they're worth seeing again. The longer your
                archive grows, the more this surprises you.
              </p>
              <p class="feat-plus-note">This is what Plus unlocks.</p>
            </div>
            <div class="feat-visual">
              <div class="screenshot-ph feat-ph">
                <span>Resurfacing screen</span>
              </div>
            </div>
          </div>

          <!-- Feature 2: Dashboard -->
          <div class="feat feat-flip reveal">
            <div class="feat-copy">
              <span class="feat-tag tag-blue">Daily Dashboard</span>
              <h3>Capture today<br><em>quickly.</em></h3>
              <p>
                One calm screen every morning. Log your mood, tick habits,
                write one line. Done in under 20 seconds — then get on with
                your day.
              </p>
            </div>
            <div class="feat-visual">
              <div class="screenshot-ph feat-ph">
                <span>Dashboard screen</span>
              </div>
            </div>
          </div>

          <!-- Feature 3: Journal -->
          <div class="feat reveal">
            <div class="feat-copy">
              <span class="feat-tag tag-green">Journal</span>
              <h3>Write. Reflect.<br><em>Revisit.</em></h3>
              <p>
                A journal that captures the shape of your days — moods,
                tags, photos, and a focused space to just write.
              </p>
            </div>
            <div class="feat-visual">
              <div class="screenshot-ph feat-ph">
                <span>Journal screen</span>
              </div>
            </div>
          </div>

          <!-- Feature 4: Habits -->
          <div class="feat feat-flip reveal">
            <div class="feat-copy">
              <span class="feat-tag tag-amber">Habits &amp; Patterns</span>
              <h3>Build a better<br><em>you.</em></h3>
              <p>
                Streaks and history — with the story behind the data.
                Habits become part of your narrative, not just numbers
                on a tracker.
              </p>
            </div>
            <div class="feat-visual">
              <div class="screenshot-ph feat-ph">
                <span>Habits screen</span>
              </div>
            </div>
          </div>

        </div>
      </section>

      <!-- ── TIMELINE TEASER ─────────────────────────────────────────── -->
      <section class="timeline-teaser">
        <div class="tt-inner">
          <div class="tt-copy reveal">
            <span class="feat-tag tag-blue" style="display:inline-block;margin-bottom:16px">My Story · Timeline</span>
            <h2>See your whole life<br><em>at a glance.</em></h2>
            <p>
              Zoom out from the daily noise. Your memories, phases,
              milestones and turning points — arranged across years.
            </p>
          </div>
          <div class="tt-visual reveal d1" aria-hidden="true">
            <div class="screenshot-ph tt-ph">
              <span>Timeline / My Story screen</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ── PRIVACY ─────────────────────────────────────────────────── -->
      <section id="privacy" class="privacy">
        <div class="privacy-inner">

          <div class="privacy-header reveal">
            <h2>Your life data<br><em>stays yours.</em></h2>
            <p>
              All My Days is designed around the privacy guarantees
              a personal life archive deserves from day one.
            </p>
          </div>

          <div class="privacy-grid reveal d1">
            <article v-for="item in privacyItems" :key="item.title" class="priv-item">
              <UIcon :name="item.icon" class="priv-icon"/>
              <div>
                <h3>{{ item.title }}</h3>
                <p>{{ item.body }}</p>
              </div>
            </article>
          </div>

        </div>
      </section>

      <!-- ── FINAL CTA ───────────────────────────────────────────────── -->
      <section class="final">
        <div class="final-glow" aria-hidden="true"/>
        <div class="final-inner">
          <h2 class="reveal">Begin your <em>timeline.</em></h2>
          <p class="final-sub reveal d1">
            Your days are passing. The best time to start recording them was yesterday.
          </p>
          <div class="final-ctas reveal d2">
            <NuxtLink to="/login?tab=signup" class="btn-primary btn-lg">
              Start Free
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </NuxtLink>
            <a href="#" class="app-pill" aria-disabled="true" @click.prevent>
              <svg class="app-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>
              iOS
            </a>
            <a href="#" class="app-pill" aria-disabled="true" @click.prevent>
              <svg class="app-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.18 23.76c.33.18.7.2 1.06.04l12.26-6.89-2.54-2.54-10.78 9.39zM.32 1.5C.12 1.85 0 2.28 0 2.78v18.44c0 .5.12.92.33 1.27L12.18 11 .32 1.5zM20.49 10.28l-2.76-1.55-2.84 2.83 2.84 2.83 2.78-1.56c.79-.45.79-1.55-.02-2.55zM4.24.21L16.5 7.1l-2.54 2.54L4.24.21z"/></svg>
              Android
            </a>
          </div>
          <div class="final-pricing reveal d2">
            Free to start &nbsp;·&nbsp; Plus from $5/month &nbsp;·&nbsp; Lifetime from $140
            <NuxtLink to="/pricing" class="pricing-link">Compare plans →</NuxtLink>
          </div>
          <p class="final-soon reveal d3">macOS &amp; Windows coming soon</p>
        </div>
      </section>

    </main>

    <!-- ── FOOTER ─────────────────────────────────────────────────── -->
    <footer class="footer">
      <div class="footer-inner">
        <div class="footer-brand">
          <img src="/icon-192.png" alt="" width="28" height="28" class="footer-logo-img" aria-hidden="true">
          All My Days
        </div>
        <nav class="footer-links" aria-label="Footer">
          <NuxtLink to="#features">Features</NuxtLink>
          <NuxtLink to="/pricing">Pricing</NuxtLink>
          <NuxtLink to="/privacy">Privacy</NuxtLink>
          <NuxtLink to="/terms">Terms</NuxtLink>
        </nav>
        <div class="footer-copy">
          <span>© 2026 All My Days</span>
          <span>Private by default. Your data stays yours.</span>
        </div>
      </div>
    </footer>

  </div>
</template>

<style scoped>
/* ─── Reset & base ───────────────────────────────────────────────── */
:global(html) { scroll-behavior: smooth; }

.lp, .lp *, .lp *::before, .lp *::after { box-sizing: border-box; }

.lp {
  /* Palette */
  --c-bg:      #080809;
  --c-surface: #111114;
  --c-raise:   #18181c;
  --c-border:  rgba(255,255,255,0.06);
  --c-border-m:rgba(255,255,255,0.10);
  --c-t1:      #ededea;
  --c-t2:      #888680;
  --c-t3:      #3c3b38;
  --c-blue:    #3b82f6;
  --c-blue-l:  #60a5fa;
  --c-blue-d:  rgba(59,130,246,0.12);
  --c-blue-g:  rgba(59,130,246,0.22);
  --c-green:   #4ade80;
  --c-amber:   #fbbf24;
  --c-rose:    #fb7185;
  --c-teal:    #2dd4bf;
  --c-gold:    #c9a96e;

  /* Layout */
  --max: 1120px;
  --ease: cubic-bezier(0.16, 1, 0.3, 1);

  /* Fonts */
  --f-display: 'IBM Plex Sans', system-ui, sans-serif;
  --f-body:    'Source Sans 3', system-ui, sans-serif;

  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  background: var(--c-bg);
  color: var(--c-t1);
  font-family: var(--f-body);
  font-size: 16px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

/* Film grain overlay */
.lp::after {
  content: '';
  position: fixed;
  inset: 0;
  z-index: 999;
  pointer-events: none;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.04'/%3E%3C/svg%3E");
  opacity: 0.38;
}

.lp a { color: inherit; text-decoration: none; }
.lp h1, .lp h2, .lp h3 { font-family: var(--f-display); font-weight: 400; line-height: 1.1; }
.lp em { font-style: italic; color: var(--c-blue); }
.lp strong { color: var(--c-t1); font-weight: 600; }

/* ─── Reveal animations ──────────────────────────────────────────── */
.reveal {
  opacity: 0;
  transform: translateY(18px);
  transition: opacity 0.7s var(--ease), transform 0.7s var(--ease);
}
.reveal.in { opacity: 1; transform: none; }
.d1 { transition-delay: 0.1s; }
.d2 { transition-delay: 0.2s; }
.d3 { transition-delay: 0.3s; }

/* ─── NAV ────────────────────────────────────────────────────────── */
.nav {
  position: fixed;
  inset: 0 0 auto;
  z-index: 500;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 58px;
  padding: 0 40px;
  border-bottom: 1px solid transparent;
  transition: background 0.35s, border-color 0.35s, backdrop-filter 0.35s;
}
.nav.scrolled {
  background: rgba(8,8,9,0.88);
  backdrop-filter: blur(20px) saturate(140%);
  border-bottom-color: var(--c-border);
}
.nav-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  font-family: var(--f-display);
  font-size: 16px;
  font-weight: 500;
  color: var(--c-t1);
  letter-spacing: -0.01em;
}
.nav-logo-img {
  width: 28px; height: 28px;
  border-radius: 7px;
  object-fit: contain;
}
.nav-links {
  display: flex;
  gap: 32px;
  font-family: var(--f-body);
  font-size: 13.5px;
  color: var(--c-t2);
}
.nav-links a { transition: color 0.18s; }
.nav-links a:hover { color: var(--c-t1); }
.nav-actions {
  display: flex;
  align-items: center;
  gap: 14px;
}
.nav-signin {
  font-family: var(--f-body);
  font-size: 13.5px;
  color: var(--c-t2);
  transition: color 0.18s;
}
.nav-signin:hover { color: var(--c-t1); }
.nav-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 8px;
  background: var(--c-blue);
  color: #fff;
  font-family: var(--f-body);
  font-size: 13.5px;
  font-weight: 500;
  transition: all 0.2s var(--ease);
}
.nav-cta:hover { background: var(--c-blue-l); box-shadow: 0 0 24px var(--c-blue-g); transform: translateY(-1px); }

/* ─── SHARED BUTTON STYLES ───────────────────────────────────────── */
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 13px 28px;
  border-radius: 10px;
  background: var(--c-blue);
  color: #fff;
  font-family: var(--f-body);
  font-size: 15px;
  font-weight: 500;
  transition: all 0.22s var(--ease);
}
.btn-primary:hover { background: var(--c-blue-l); box-shadow: 0 0 36px var(--c-blue-g); transform: translateY(-1px); }
.btn-primary.btn-lg { padding: 15px 36px; border-radius: 50px; font-size: 16px; }

.btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 13px 24px;
  border-radius: 10px;
  border: 1px solid var(--c-border-m);
  background: transparent;
  color: var(--c-t2);
  font-family: var(--f-body);
  font-size: 15px;
  transition: all 0.2s var(--ease);
}
.btn-ghost:hover { border-color: var(--c-border-m); background: var(--c-surface); color: var(--c-t1); }

.app-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 16px;
  border: 1px solid var(--c-border-m);
  border-radius: 8px;
  background: var(--c-surface);
  color: var(--c-t2);
  font-family: var(--f-body);
  font-size: 13px;
  transition: border-color 0.2s, background 0.2s, color 0.2s;
  cursor: default;
}
.app-icon { width: 15px; height: 15px; opacity: 0.55; flex-shrink: 0; }

/* ─── SCREENSHOT PLACEHOLDER ─────────────────────────────────────── */
.screenshot-ph {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--c-border-m);
  border-radius: 16px;
  background: var(--c-surface);
  color: var(--c-t3);
  font-family: var(--f-body);
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  overflow: hidden;
}
.screenshot-ph::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, rgba(59,130,246,0.04) 0%, transparent 60%);
  pointer-events: none;
}
.hero-ph   { position: relative; width: 100%; aspect-ratio: 4/3; box-shadow: 0 48px 96px rgba(0,0,0,0.55); animation: float 7s ease-in-out infinite; }
.feat-ph   { position: relative; width: 100%; aspect-ratio: 16/10; }
.tt-ph     { position: relative; width: 100%; aspect-ratio: 21/9; }

@keyframes float {
  0%, 100% { transform: translateY(0) rotate(0.3deg); }
  50%       { transform: translateY(-10px) rotate(0.3deg); }
}

/* ─── HERO ───────────────────────────────────────────────────────── */
.hero {
  position: relative;
  min-height: 100vh;
  display: flex;
  align-items: center;
  padding: 100px 40px 80px;
  overflow: hidden;
}
.hero-stars {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%; height: 100%;
  pointer-events: none;
}
.hero-glow {
  position: absolute;
  top: -10%;
  left: 50%;
  transform: translateX(-50%);
  width: 900px;
  height: 600px;
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(59,130,246,0.06) 0%, transparent 66%);
  pointer-events: none;
  z-index: 0;
}
.hero-inner {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 80px;
  align-items: center;
  max-width: var(--max);
  width: 100%;
  margin: 0 auto;
}
.hero-eyebrow {
  display: inline-block;
  padding: 4px 12px;
  border: 1px solid rgba(59,130,246,0.3);
  border-radius: 20px;
  background: rgba(59,130,246,0.08);
  color: var(--c-blue-l);
  font-family: var(--f-body);
  font-size: 11.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  margin-bottom: 24px;
}
.hero-h1 {
  font-size: clamp(40px, 4.8vw, 68px);
  letter-spacing: -0.03em;
  color: var(--c-t1);
  margin-bottom: 20px;
}
.hero-body {
  font-family: var(--f-display);
  font-size: clamp(15px, 1.4vw, 18px);
  font-weight: 300;
  font-style: italic;
  color: var(--c-t2);
  line-height: 1.65;
  margin-bottom: 10px;
}
.hero-tribe {
  font-family: var(--f-body);
  font-size: 13px;
  color: var(--c-t3);
  margin-bottom: 36px;
  letter-spacing: 0.01em;
}
.hero-cta-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
.hero-apps {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.apps-soon {
  font-family: var(--f-body);
  font-size: 11.5px;
  color: var(--c-t3);
  margin-left: 4px;
}
.hero-visual { position: relative; }

/* Floating badges */
.float-badge {
  position: absolute;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid var(--c-border-m);
  border-radius: 12px;
  background: var(--c-raise);
  box-shadow: 0 16px 48px rgba(0,0,0,0.5);
  font-family: var(--f-body);
  font-size: 12.5px;
  color: var(--c-t1);
  padding: 10px 14px;
  pointer-events: none;
}
.float-memory { bottom: -16px; left: -24px; }
.float-streak { top: -14px; right: -20px; flex-direction: column; gap: 2px; text-align: center; }
.float-badge-dot {
  width: 28px; height: 28px;
  border-radius: 8px;
  flex-shrink: 0;
  background: linear-gradient(135deg, var(--c-blue), var(--c-teal));
  opacity: 0.85;
}
.float-title { font-size: 12.5px; font-weight: 500; }
.float-sub   { font-size: 10.5px; color: var(--c-t3); }
.streak-num  { font-family: var(--f-display); font-size: 20px; font-weight: 500; color: var(--c-amber); line-height: 1; }
.streak-label { font-size: 10.5px; color: var(--c-t3); }

/* ─── CONVERGENCE ────────────────────────────────────────────────── */
.converge {
  border-top: 1px solid var(--c-border);
  background: var(--c-surface);
  padding: 90px 40px;
}
.converge-inner {
  max-width: var(--max);
  margin: 0 auto;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 80px;
  align-items: center;
}
.converge-copy h2 {
  font-size: clamp(26px, 3vw, 42px);
  color: var(--c-t1);
  margin-bottom: 20px;
  letter-spacing: -0.025em;
}
.converge-copy p {
  font-family: var(--f-display);
  font-size: clamp(15px, 1.4vw, 18px);
  font-weight: 300;
  font-style: italic;
  color: var(--c-t2);
  line-height: 1.7;
}
.converge-diagram {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
}
.fragment-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}
.fragment {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border: 1px solid var(--c-border-m);
  border-radius: 8px;
  background: var(--c-bg);
  font-family: var(--f-body);
  font-size: 12.5px;
  color: var(--c-t2);
}
.frag-icon { width: 14px; height: 14px; color: var(--c-t3); }
.converge-arrow {
  color: var(--c-t3);
  opacity: 0.5;
}
.converge-result {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 22px;
  border: 1px solid rgba(59,130,246,0.25);
  border-radius: 12px;
  background: rgba(59,130,246,0.07);
  font-family: var(--f-display);
  font-size: 15px;
  font-weight: 500;
  color: var(--c-t1);
}
.result-icon { width: 20px; height: 20px; color: var(--c-blue-l); }
.result-tag {
  font-family: var(--f-body);
  font-size: 11px;
  color: var(--c-blue-l);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  margin-left: 6px;
  opacity: 0.7;
}

/* ─── FEATURES ───────────────────────────────────────────────────── */
.features {
  border-top: 1px solid var(--c-border);
  padding: 100px 40px;
  background: var(--c-bg);
}
.features-inner { max-width: var(--max); margin: 0 auto; }

.features-intro {
  text-align: center;
  margin-bottom: 72px;
}
.features-intro h2 {
  font-size: clamp(28px, 3.5vw, 48px);
  color: var(--c-t1);
  margin-bottom: 12px;
  letter-spacing: -0.025em;
}
.features-intro p {
  font-family: var(--f-display);
  font-style: italic;
  font-weight: 300;
  font-size: clamp(14px, 1.3vw, 17px);
  color: var(--c-t2);
}

.feat {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 64px;
  align-items: center;
  margin-bottom: 80px;
}
.feat:last-child { margin-bottom: 0; }
.feat-flip { direction: rtl; }
.feat-flip > * { direction: ltr; }

.feat-tag {
  display: inline-block;
  padding: 3px 10px;
  border-radius: 4px;
  font-family: var(--f-body);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  margin-bottom: 14px;
}
.tag-rose  { background: rgba(251,113,133,0.12); color: var(--c-rose); }
.tag-blue  { background: rgba(59,130,246,0.12);  color: var(--c-blue-l); }
.tag-green { background: rgba(74,222,128,0.12);  color: var(--c-green); }
.tag-amber { background: rgba(251,191,36,0.12);  color: var(--c-amber); }

.feat-copy h3 {
  font-size: clamp(22px, 2.4vw, 34px);
  color: var(--c-t1);
  letter-spacing: -0.025em;
  margin-bottom: 14px;
}
.feat-copy p {
  font-family: var(--f-body);
  font-size: clamp(14.5px, 1.2vw, 16.5px);
  color: var(--c-t2);
  line-height: 1.72;
  margin-bottom: 10px;
}
.feat-plus-note {
  display: inline-block;
  padding: 5px 12px;
  border: 1px solid rgba(59,130,246,0.25);
  border-radius: 6px;
  background: rgba(59,130,246,0.07);
  color: var(--c-blue-l) !important;
  font-size: 12.5px !important;
  font-style: normal;
  margin-top: 6px;
}

/* ─── TIMELINE TEASER ────────────────────────────────────────────── */
.timeline-teaser {
  border-top: 1px solid var(--c-border);
  background: var(--c-surface);
  padding: 100px 40px;
}
.tt-inner {
  max-width: var(--max);
  margin: 0 auto;
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: 64px;
  align-items: center;
}
.tt-copy h2 {
  font-size: clamp(26px, 3vw, 42px);
  color: var(--c-t1);
  letter-spacing: -0.025em;
  margin-bottom: 16px;
}
.tt-copy p {
  font-family: var(--f-display);
  font-style: italic;
  font-weight: 300;
  font-size: clamp(14px, 1.3vw, 17px);
  color: var(--c-t2);
  line-height: 1.7;
}

/* ─── PRIVACY ────────────────────────────────────────────────────── */
.privacy {
  border-top: 1px solid var(--c-border);
  padding: 100px 40px;
  background: var(--c-bg);
}
.privacy-inner { max-width: var(--max); margin: 0 auto; }
.privacy-header {
  margin-bottom: 52px;
  max-width: 520px;
}
.privacy-header h2 {
  font-size: clamp(28px, 3.5vw, 48px);
  color: var(--c-t1);
  letter-spacing: -0.025em;
  margin-bottom: 14px;
}
.privacy-header p {
  font-family: var(--f-display);
  font-style: italic;
  font-weight: 300;
  font-size: clamp(14px, 1.3vw, 17px);
  color: var(--c-t2);
  line-height: 1.7;
}
.privacy-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  border: 1px solid var(--c-border);
  border-radius: 20px;
  overflow: hidden;
  background: var(--c-surface);
}
.priv-item {
  display: grid;
  grid-template-columns: 28px 1fr;
  gap: 16px;
  padding: 32px;
  border-right: 1px solid var(--c-border);
  border-bottom: 1px solid var(--c-border);
}
.priv-item:nth-child(2n) { border-right: 0; }
.priv-item:nth-child(3), .priv-item:nth-child(4) { border-bottom: 0; }
.priv-icon { width: 20px; height: 20px; color: var(--c-blue-l); margin-top: 1px; }
.priv-item h3 {
  font-family: var(--f-display);
  font-size: 16px;
  font-weight: 500;
  color: var(--c-t1);
  margin-bottom: 6px;
  letter-spacing: -0.01em;
}
.priv-item p {
  font-family: var(--f-body);
  font-size: 13.5px;
  color: var(--c-t2);
  line-height: 1.6;
}

/* ─── FINAL CTA ──────────────────────────────────────────────────── */
.final {
  position: relative;
  border-top: 1px solid var(--c-border);
  padding: 130px 40px;
  background: var(--c-surface);
  text-align: center;
  overflow: hidden;
}
.final-glow {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 700px;
  height: 500px;
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(59,130,246,0.07) 0%, transparent 68%);
  pointer-events: none;
}
.final-inner {
  position: relative;
  z-index: 1;
  max-width: 600px;
  margin: 0 auto;
}
.final-inner h2 {
  font-size: clamp(32px, 5vw, 64px);
  color: var(--c-t1);
  letter-spacing: -0.03em;
  margin-bottom: 16px;
}
.final-sub {
  font-family: var(--f-display);
  font-style: italic;
  font-weight: 300;
  font-size: clamp(15px, 1.5vw, 18px);
  color: var(--c-t2);
  margin-bottom: 40px;
}
.final-ctas {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}
.final-pricing {
  font-family: var(--f-body);
  font-size: 13px;
  color: var(--c-t3);
  margin-bottom: 12px;
}
.pricing-link {
  display: inline-block;
  margin-left: 10px;
  color: var(--c-blue-l);
  font-size: 13px;
  transition: color 0.18s;
}
.pricing-link:hover { color: var(--c-t1); }
.final-soon {
  font-family: var(--f-body);
  font-size: 11.5px;
  color: var(--c-t3);
}

/* ─── FOOTER ─────────────────────────────────────────────────────── */
.footer {
  border-top: 1px solid var(--c-border);
  padding: 32px 40px;
  background: var(--c-bg);
}
.footer-inner {
  max-width: var(--max);
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}
.footer-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--f-display);
  font-size: 15px;
  font-weight: 500;
  color: var(--c-t2);
}
.footer-logo-img {
  width: 22px; height: 22px;
  border-radius: 6px;
  object-fit: contain;
  opacity: 0.7;
}
.footer-links {
  display: flex;
  gap: 20px;
  font-family: var(--f-body);
  font-size: 13px;
  color: var(--c-t3);
}
.footer-links a { transition: color 0.18s; }
.footer-links a:hover { color: var(--c-t2); }
.footer-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-family: var(--f-body);
  font-size: 11.5px;
  color: var(--c-t3);
}

/* ─── LINE BREAK HINTS ───────────────────────────────────────────── */
.br-d { display: block; }

/* ─── RESPONSIVE ─────────────────────────────────────────────────── */
@media (max-width: 960px) {
  .hero-inner,
  .converge-inner,
  .feat,
  .tt-inner {
    grid-template-columns: 1fr;
    gap: 48px;
  }
  .feat-flip { direction: ltr; }
  .float-badge { display: none; }
  .hero-ph { aspect-ratio: 16/10; }
}

@media (max-width: 760px) {
  .nav { padding: 0 20px; }
  .nav-links { display: none; }
  .hero { padding: 90px 20px 64px; }
  .hero-h1 { font-size: clamp(36px, 11vw, 54px); }
  .converge, .features, .timeline-teaser, .privacy, .final, .footer { padding-left: 20px; padding-right: 20px; }
  .privacy-grid { grid-template-columns: 1fr; }
  .priv-item { border-right: 0; }
  .priv-item:nth-child(3) { border-bottom: 1px solid var(--c-border); }
  .priv-item:nth-child(4) { border-bottom: 0; }
  .footer-inner { flex-direction: column; align-items: flex-start; }
  .footer-copy { align-items: flex-start; }
  .br-d { display: none; }
  .final-ctas { flex-direction: column; align-items: center; }
  .hero-apps { flex-direction: column; align-items: flex-start; }
  .fragment-grid { gap: 6px; }
}

@media (max-width: 480px) {
  .nav-signin { display: none; }
  .feat { gap: 32px; margin-bottom: 56px; }
  .features { padding-top: 72px; }
}

@media (prefers-reduced-motion: reduce) {
  .lp *, .lp *::before, .lp *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
  .reveal { opacity: 1; transform: none; }
}

.lp :focus-visible {
  outline: 2px solid color-mix(in srgb, var(--c-blue) 70%, white);
  outline-offset: 3px;
}
</style>
