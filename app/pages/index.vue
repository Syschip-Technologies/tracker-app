<script setup lang="ts">
definePageMeta({ layout: false, ssr: true })

useHead({
  title: 'All My Days — Your life, visualized through time',
  meta: [
    {
      name: 'description',
      content:
        'All My Days captures your thoughts, habits, media, and milestones in a private visual timeline.'
    },
    { property: 'og:title', content: 'All My Days — Your life, visualized through time' },
    {
      property: 'og:description',
      content:
        'A calm private archive for the beautiful moments of your life, woven into a visual narrative across years.'
    },
    { property: 'og:type', content: 'website' }
  ]
})

const isScrolled = ref(false)
const pageEl = ref<HTMLElement | null>(null)
const starsCanvas = ref<HTMLCanvasElement | null>(null)

let revealObserver: IntersectionObserver | null = null
let connectorFrameId: number | null = null
let starFrameId: number | null = null
let lastStarFrameTime = 0
let cleanupStarResize: (() => void) | null = null

const navLinks = [
  { label: "Why it's different", to: '#story' },
  { label: 'Timeline', to: '#timeline' },
  { label: 'Features', to: '#features' },
  { label: 'Privacy', to: '#for' },
  { label: 'Pricing', to: '/pricing' }
]

const storyNodes = [
  {
    key: 'l1',
    sideClass: 'spoke-l1',
    label: 'Timeline',
    note: 'Your life across years',
    iconName: 'i-lucide-calendar-heart'
  },
  {
    key: 'l2',
    sideClass: 'spoke-l2',
    label: 'Habits',
    note: 'Streaks with context',
    iconName: 'i-lucide-check-circle-2'
  },
  {
    key: 'l3',
    sideClass: 'spoke-l3',
    label: 'Mood',
    note: 'How you felt',
    iconName: 'i-lucide-heart'
  },
  {
    key: 'r1',
    sideClass: 'spoke-r1',
    label: 'Milestones',
    note: 'Moments that mattered',
    iconName: 'i-lucide-milestone'
  },
  {
    key: 'r2',
    sideClass: 'spoke-r2',
    label: 'Media',
    note: 'Photos & videos',
    iconName: 'i-lucide-image'
  },
  {
    key: 'r3',
    sideClass: 'spoke-r3',
    label: 'Journal',
    note: 'Daily reflections',
    iconName: 'i-lucide-notebook-pen'
  }
]

const features = [
  {
    number: '01',
    titleStart: 'Rediscover what',
    titleEm: 'mattered.',
    desc:
      'From Your Journey brings back journal entries, habit milestones, media memories, and My Story moments when they are worth seeing again. The longer your archive grows, the more this surprises you. This is what Plus unlocks.',
    tag: 'From Your Journey',
    tagClass: 'tag-r',
    preview: 'Resurfacing · App Screenshot',
    reverse: false,
    icon: 'journey'
  },
  {
    number: '02',
    titleStart: 'Capture today',
    titleEm: 'quickly.',
    desc:
      'A command center for your life. Log anything in seconds — journal entry, habit completion, or a moment worth keeping. One calm screen, every morning.',
    tag: 'Daily Dashboard',
    tagClass: 'tag-p',
    preview: 'Dashboard · App Screenshot',
    reverse: true,
    icon: 'dashboard'
  },
  {
    number: '03',
    titleStart: 'Write. Reflect.',
    titleEm: 'Revisit.',
    desc:
      "A journal that captures the shape of your days - moods, tags, photos, videos and, of course, a focused space to just write.",
    tag: 'Journal',
    tagClass: 'tag-g',
    preview: 'Journal · App Screenshot',
    reverse: false,
    icon: 'journal'
  },
  {
    number: '04',
    titleStart: 'Build a better',
    titleEm: 'you.',
    desc:
      'Track what matters with context. Streaks and history — with the story behind the data. Habits become part of your narrative, not just numbers.',
    tag: 'Habits & Patterns',
    tagClass: 'tag-a',
    preview: 'Habits · App Screenshot',
    reverse: true,
    icon: 'pulse'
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
    icon: 'i-lucide-database-backup',
    title: 'Your data is yours',
    desc:
      'Export your data, delete your account, and leave without being trapped.'
  },
  {
    icon: 'i-lucide-badge-x',
    title: 'No ads or selling',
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
    icon: 'i-lucide-sparkles',
    title: 'Optional AI',
    desc:
      'AI insights are opt-in and only process the data needed for the feature.'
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
  if (!pageEl.value || !('IntersectionObserver' in window)) {
    pageEl.value?.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'))
    return
  }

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

const scheduleConnectorUpdate = () => {
  if (connectorFrameId !== null) cancelAnimationFrame(connectorFrameId)
  connectorFrameId = requestAnimationFrame(() => {
    connectorFrameId = null
    updateConnectorLines()
  })
}

const updateConnectorLines = () => {
  if (!pageEl.value || window.innerWidth <= 860) return

  const container = pageEl.value.querySelector<HTMLElement>('.story-inner')
  const hub = pageEl.value.querySelector<HTMLElement>('#hub-element')
  if (!container || !hub) return

  const cRect = container.getBoundingClientRect()
  const hRect = hub.getBoundingClientRect()
  const hubLineGap = 28
  const hubCenterX = hRect.left - cRect.left + hRect.width / 2
  const hubCenterY = hRect.top - cRect.top + hRect.height / 2
  const hubHalfWidth = hRect.width / 2 + hubLineGap
  const hubHalfHeight = hRect.height / 2 + hubLineGap

  storyNodes.forEach(({ key }) => {
    const tile = pageEl.value?.querySelector<HTMLElement>(`#tile-${key}`)
    const line = pageEl.value?.querySelector<SVGLineElement>(`#line-${key}`)
    if (!tile || !line) return

    const tRect = tile.getBoundingClientRect()
    const tcx = tRect.left - cRect.left + tRect.width / 2
    const tcy = tRect.top - cRect.top + tRect.height / 2
    const hubDx = tcx - hubCenterX
    const hubDy = tcy - hubCenterY
    const hubScale = Math.min(
      Math.abs(hubDx) > 1e-6 ? hubHalfWidth / Math.abs(hubDx) : Infinity,
      Math.abs(hubDy) > 1e-6 ? hubHalfHeight / Math.abs(hubDy) : Infinity
    )
    const sx = hubCenterX + hubDx * hubScale
    const sy = hubCenterY + hubDy * hubScale
    const dx = tcx - sx
    const dy = tcy - sy
    const tileL = tRect.left - cRect.left
    const tileR = tRect.right - cRect.left
    const tileT = tRect.top - cRect.top
    const tileB = tRect.bottom - cRect.top
    let bestT = Infinity
    const eps = 1e-6

    if (Math.abs(dx) > eps) {
      const leftT = (tileL - sx) / dx
      if (leftT > 0) {
        const iy = sy + leftT * dy
        if (iy >= tileT && iy <= tileB && leftT < bestT) bestT = leftT
      }

      const rightT = (tileR - sx) / dx
      if (rightT > 0) {
        const iy = sy + rightT * dy
        if (iy >= tileT && iy <= tileB && rightT < bestT) bestT = rightT
      }
    }

    if (Math.abs(dy) > eps) {
      const topT = (tileT - sy) / dy
      if (topT > 0) {
        const ix = sx + topT * dx
        if (ix >= tileL && ix <= tileR && topT < bestT) bestT = topT
      }

      const bottomT = (tileB - sy) / dy
      if (bottomT > 0) {
        const ix = sx + bottomT * dx
        if (ix >= tileL && ix <= tileR && bottomT < bestT) bestT = bottomT
      }
    }

    const ex = bestT < Infinity ? sx + bestT * dx : tcx
    const ey = bestT < Infinity ? sy + bestT * dy : tcy

    line.setAttribute('x1', String(sx))
    line.setAttribute('y1', String(sy))
    line.setAttribute('x2', String(ex))
    line.setAttribute('y2', String(ey))
  })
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

  starFrameId = requestAnimationFrame(stepHeroStars)
}

onMounted(async () => {
  handleScroll()
  window.addEventListener('scroll', handleScroll, { passive: true })
  window.addEventListener('resize', scheduleConnectorUpdate, { passive: true })
  cleanupStarResize = () => window.removeEventListener('resize', startHeroStarAnimation)
  window.addEventListener('resize', startHeroStarAnimation, { passive: true })

  setupRevealObserver()

  await nextTick()
  scheduleConnectorUpdate()
  startHeroStarAnimation()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  window.removeEventListener('resize', scheduleConnectorUpdate)
  revealObserver?.disconnect()
  cleanupStarResize?.()
  stopHeroStarAnimation()

  if (connectorFrameId !== null) cancelAnimationFrame(connectorFrameId)
})
</script>

<template>
  <div ref="pageEl" class="landing-page">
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
          <span>Start Free</span>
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
              You're already living<br>
              <em>a remarkable story.</em>
            </h1>
            <p class="hero-body reveal d1">
              Log your mood, tick a habit, write one line — in under 20 seconds. Watch your days
              become a story you can actually revisit.
            </p>
            <p class="hero-tribe reveal d1">
              For people who believe their days are worth remembering.
            </p>
            <div class="platform-block reveal d2">
              <NuxtLink to="/login?tab=signup" class="cta-primary">
                <span>Start Free</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </NuxtLink>
              <div class="platform-or">or download the app</div>
              <div class="app-btns">
                <a href="#" class="store-btn" aria-disabled="true" @click.prevent>
                  <svg class="store-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
                  </svg>
                  iOS
                </a>
                <a href="#" class="store-btn" aria-disabled="true" @click.prevent>
                  <svg class="store-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M3.18 23.76c.33.18.7.2 1.06.04l12.26-6.89-2.54-2.54-10.78 9.39zM.32 1.5C.12 1.85 0 2.28 0 2.78v18.44c0 .5.12.92.33 1.27L12.18 11 .32 1.5zM20.49 10.28l-2.76-1.55-2.84 2.83 2.84 2.83 2.78-1.56c.79-.45.79-1.55-.02-2.55zM4.24.21L16.5 7.1l-2.54 2.54L4.24.21z" />
                  </svg>
                  Android
                </a>
              </div>
              <span class="coming-soon-note">macOS & Windows apps coming soon</span>
            </div>
          </div>

          <div class="hero-visual reveal d1">
            <div class="hero-ph" aria-hidden="true">
              <!-- Dashboard mockup -->
              <div class="mock-dash">
                <div class="mock-dash-header">
                  <span class="mock-dash-date">Mon · Jun 22</span>
                  <span class="mock-dash-streak">47 🔥</span>
                </div>
                <div class="mock-dash-mood">
                  <span class="mock-mood-label">How are you feeling?</span>
                  <div class="mock-mood-pills">
                    <span class="mock-mood-pill active">😌 Calm</span>
                    <span class="mock-mood-pill">😄 Happy</span>
                    <span class="mock-mood-pill">😔 Low</span>
                  </div>
                </div>
                <div class="mock-dash-entry">
                  <span class="mock-entry-label">One line about today</span>
                  <div class="mock-entry-box">
                    <span class="mock-entry-cursor">Finished the chapter I kept putting off</span>
                  </div>
                </div>
                <div class="mock-dash-habits">
                  <div class="mock-habit done">
                    <span class="mock-habit-check">✓</span>
                    <span>Morning walk</span>
                  </div>
                  <div class="mock-habit done">
                    <span class="mock-habit-check">✓</span>
                    <span>Read 20 min</span>
                  </div>
                  <div class="mock-habit">
                    <span class="mock-habit-empty"></span>
                    <span>Meditate</span>
                  </div>
                </div>
              </div>
            </div>
            <div class="hero-badge-float2">
              <div class="streak-wrap">
                <div class="streak-num">47</div>
                <div class="streak-label">day streak 🔥</div>
              </div>
            </div>
            <div class="hero-badge-float">
              <div class="badge-icon" aria-hidden="true"></div>
              <div class="badge-copy">
                <div class="badge-label">From 1 year ago</div>
                <div class="badge-sub">A memory resurfaced</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="story" class="story-section">
        <div class="story-inner">
          <svg class="spoke-connectors" aria-hidden="true">
            <line v-for="node in storyNodes" :id="`line-${node.key}`" :key="node.key" />
          </svg>

          <div class="hub-spoke-container">
            <div
              v-for="node in storyNodes"
              :id="`tile-${node.key}`"
              :key="node.key"
              class="capture-node"
              :class="node.sideClass"
            >
              <div class="node-icon-wrap" aria-hidden="true">
                <UIcon :name="node.iconName" class="node-icon" />
              </div>
              <div class="node-content">
                <div class="capture-label">{{ node.label }}</div>
                <div class="capture-note">{{ node.note }}</div>
              </div>
            </div>

            <div id="hub-element" class="story-hub">
              <h2 class="section-h reveal">
                You're already living<br><em>a remarkable story.</em>
              </h2>
              <p class="section-sub reveal d2">
                You already have a camera roll, a notes app, and a habit tracker.
                All My Days is where they become a story.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="timeline" class="timeline-section">
        <div class="tl-inner">
          <div class="tl-top">
            <p class="section-sub reveal d2">
              Zoom out from the daily noise. See your memories, phases, milestones, and turning
              points arranged across decades.
            </p>
            <div>
              <h2 class="section-h reveal mr-6">The <em>Life Timeline.</em></h2>
            </div>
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
            <span class="ph-block-label">Timeline · "My Story" View</span>
          </div>
        </div>
      </section>

      <section id="features" class="features-section">
        <div class="features-inner">
          <div class="features-header">
            <h2 class="section-h reveal">
              Everything you need,<br><em>nothing you don't.</em>
            </h2>
            <p class="section-sub reveal d2">A calm, intentional tool — not another productivity system.</p>
          </div>

          <div class="feature-rows">
            <div
              v-for="feature in features"
              :key="feature.number"
              class="feature-row reveal"
              :class="{ reverse: feature.reverse }"
            >
              <div class="feature-copy">
                <div class="feature-title-row">
                  <div class="feature-title">
                    {{ feature.titleStart }} <em>{{ feature.titleEm }}</em>
                  </div>
                  <span class="feature-tag" :class="feature.tagClass">{{ feature.tag }}</span>
                </div>
                <div class="feature-desc">{{ feature.desc }}</div>
              </div>
              <div class="feature-ph">
                <div class="feature-ph-inner">
                  <!-- Journey / Resurfacing mockup -->
                  <template v-if="feature.icon === 'journey'">
                    <div class="mock-journey">
                      <div class="mock-journey-tag">From Your Journey · 1 year ago</div>
                      <div class="mock-journey-card">
                        <div class="mock-journey-date">Jun 22, 2025</div>
                        <div class="mock-journey-body">"Started something I'd been afraid to start. Feels different today."</div>
                        <div class="mock-journey-meta">
                          <span class="mock-j-mood">😌 Calm</span>
                          <span class="mock-j-habit">✓ Morning walk</span>
                        </div>
                      </div>
                      <div class="mock-journey-label">{{ feature.preview }}</div>
                    </div>
                  </template>
                  <!-- Dashboard mockup -->
                  <template v-else-if="feature.icon === 'dashboard'">
                    <div class="mock-feat-dash">
                      <div class="mock-feat-row">
                        <span class="mock-feat-dot blue"></span>
                        <span class="mock-feat-text">Today's mood logged</span>
                        <span class="mock-feat-check">✓</span>
                      </div>
                      <div class="mock-feat-row">
                        <span class="mock-feat-dot green"></span>
                        <span class="mock-feat-text">Morning walk</span>
                        <span class="mock-feat-check">✓</span>
                      </div>
                      <div class="mock-feat-row">
                        <span class="mock-feat-dot amber"></span>
                        <span class="mock-feat-text">One-line entry</span>
                        <span class="mock-feat-check">✓</span>
                      </div>
                      <div class="mock-feat-row dim">
                        <span class="mock-feat-dot"></span>
                        <span class="mock-feat-text">Meditate</span>
                        <span></span>
                      </div>
                    </div>
                    <div class="mock-journey-label">{{ feature.preview }}</div>
                  </template>
                  <!-- Journal mockup -->
                  <template v-else-if="feature.icon === 'journal'">
                    <div class="mock-journal">
                      <div class="mock-j-header">
                        <span class="mock-j-title">Jun 22</span>
                        <span class="mock-j-pill">😌 Calm</span>
                      </div>
                      <div class="mock-j-lines">
                        <div class="mock-j-line full"></div>
                        <div class="mock-j-line full"></div>
                        <div class="mock-j-line half"></div>
                      </div>
                    </div>
                    <div class="mock-journey-label">{{ feature.preview }}</div>
                  </template>
                  <!-- Habits / Pulse mockup -->
                  <template v-else>
                    <div class="mock-habits">
                      <div class="mock-habits-row" v-for="h in ['Morning walk', 'Read 20 min', 'Meditate']" :key="h">
                        <span class="mock-habits-bar" :style="{ width: h === 'Morning walk' ? '88%' : h === 'Read 20 min' ? '74%' : '52%' }"></span>
                        <span class="mock-habits-name">{{ h }}</span>
                      </div>
                    </div>
                    <div class="mock-journey-label">{{ feature.preview }}</div>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="for" class="for-section">
        <div class="for-inner">
          <div class="trust-header reveal">
            <h2 class="section-h reveal">
              Your life data should<br><em>stay yours.</em>
            </h2>
            <p class="section-sub reveal d1">
              All My Days is designed around the privacy guarantees a personal life archive should have from day one.
            </p>
          </div>
          <div class="trust-panel reveal d2">
            <div class="trust-anchor">
              <div class="trust-seal" aria-hidden="true">
                <UIcon name="i-lucide-shield-check" class="trust-seal-icon" />
              </div>
              <div>
                <div class="trust-anchor-title">Private life archive</div>
                <p class="trust-anchor-copy">
                  Built for journal entries, photos, habits, and timeline moments that deserve a higher bar than a social feed.
                </p>
              </div>
            </div>
            <div class="trust-list">
              <article v-for="guarantee in privacyGuarantees" :key="guarantee.title" class="trust-item">
                <UIcon :name="guarantee.icon" class="trust-icon" />
                <div>
                  <h3>{{ guarantee.title }}</h3>
                  <p>{{ guarantee.desc }}</p>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section class="final-cta">
        <div class="final-cta-inner">
          <h2 class="reveal">Begin your <em>timeline.</em></h2>
          <p class="sub reveal d1">
            Your days are passing. The best time to start recording them was yesterday.
          </p>
          <div class="final-btns reveal d2">
            <NuxtLink to="/login?tab=signup" class="cta-primary final-primary">
              <span>Start Free</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </NuxtLink>
            <a href="#" class="store-btn" aria-disabled="true" @click.prevent>
              <svg class="store-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
              </svg>
              iOS App
            </a>
            <a href="#" class="store-btn" aria-disabled="true" @click.prevent>
              <svg class="store-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M3.18 23.76c.33.18.7.2 1.06.04l12.26-6.89-2.54-2.54-10.78 9.39zM.32 1.5C.12 1.85 0 2.28 0 2.78v18.44c0 .5.12.92.33 1.27L12.18 11 .32 1.5zM20.49 10.28l-2.76-1.55-2.84 2.83 2.84 2.83 2.78-1.56c.79-.45.79-1.55-.02-2.55zM4.24.21L16.5 7.1l-2.54 2.54L4.24.21z" />
              </svg>
              Android App
            </a>
          </div>
          <div class="final-pricing reveal d2">
            Free to start. Plus from $5/month. Lifetime from $140.
            <NuxtLink to="/pricing" class="final-compare">Compare plans →</NuxtLink>
          </div>
          <p class="final-coming reveal d3">macOS &amp; Windows apps coming soon</p>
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
          <NuxtLink to="#features">Features</NuxtLink>
          <NuxtLink to="/privacy">Privacy</NuxtLink>
          <NuxtLink to="/terms">Terms</NuxtLink>
          <NuxtLink to="/login?tab=signup">Contact</NuxtLink>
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
  inset: 0 0 auto;
  z-index: 400;
  display: flex;
  height: 60px;
  align-items: center;
  justify-content: space-between;
  padding: 0 36px;
  border-bottom: 1px solid transparent;
  transition: background 0.4s, border-color 0.4s;
}

.nav.scrolled {
  border-bottom-color: var(--lp-b);
  background: rgba(10, 10, 12, 0.9);
  backdrop-filter: blur(22px) saturate(120%);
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
  gap: 28px;
  color: var(--lp-t2);
  font-family: var(--lp-sans);
  font-size: 13.5px;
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
  gap: 12px;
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
  padding: 6px 12px;
  border: 0;
  border-radius: 12px;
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
  gap: 72px;
  margin: 0 auto;
}

.hero-h1 {
  margin-bottom: 20px;
  color: var(--lp-t1);
  font-size: clamp(44px, 5vw, 74px);
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1.07;
}

.hero-h1 em,
.section-h em,
.feature-title em,
.final-cta h2 em {
  color: var(--lp-primary);
}

.hero-body {
  max-width: 500px;
  margin-bottom: 40px;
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

.platform-or {
  display: flex;
  max-width: 300px;
  align-items: center;
  gap: 12px;
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.platform-or::before,
.platform-or::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--lp-b);
}

.app-btns,
.final-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.store-btn {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 9px 15px;
  border: 1px solid var(--lp-bm);
  border-radius: 10px;
  background: var(--lp-card);
  color: var(--lp-t1);
  font-family: var(--lp-sans);
  font-size: 13px;
  transition: border-color 0.2s, background 0.2s;
}

.store-btn:hover,
.store-btn:focus-visible {
  border-color: var(--lp-bh);
  background: var(--lp-card2);
}

.store-btn[aria-disabled='true'] {
  cursor: default;
}

.store-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  opacity: 0.65;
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
}

.hero-ph {
  position: relative;
  display: flex;
  width: 100%;
  aspect-ratio: 4 / 3;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  overflow: hidden;
  border: 1px solid var(--lp-bm);
  border-radius: 20px;
  background: var(--lp-card);
  box-shadow: 0 40px 80px rgba(0, 0, 0, 0.5);
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 11.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  animation: float 7s ease-in-out infinite;
}

.hero-ph::before,
.ph-block::before,
.feature-ph-inner::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.04) 0%, transparent 55%);
}

.hero-ph svg,
.ph-block svg,
.feature-ph-inner svg {
  position: relative;
  z-index: 1;
  opacity: 0.15;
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

.hero-badge-float,
.hero-badge-float2 {
  position: absolute;
  z-index: 2;
  border: 1px solid var(--lp-bm);
  border-radius: 12px;
  background: var(--lp-card2);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
}

.hero-badge-float {
  bottom: -16px;
  left: -20px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 16px;
  color: var(--lp-t1);
  font-family: var(--lp-sans);
  font-size: 12.5px;
}

.hero-badge-float2 {
  top: -14px;
  right: -18px;
  padding: 10px 15px;
}

.streak-wrap,
.badge-copy {
  display: flex;
  flex-direction: column;
}

.streak-wrap {
  align-items: center;
  gap: 2px;
}

.streak-num {
  color: var(--lp-amber);
  font-family: var(--lp-display);
  font-size: 20px;
  font-weight: 500;
  line-height: 1;
}

.streak-label {
  margin-top: 1px;
  color: var(--lp-t3);
  font-size: 10.5px;
}

.badge-icon {
  display: flex;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--lp-bm);
  border-radius: 8px;
  background: var(--lp-raise);
  color: var(--lp-primary-b);
  font-size: 0;
}

.badge-icon::before {
  content: '';
  width: 11px;
  height: 11px;
  border-radius: 3px;
  background: linear-gradient(135deg, var(--lp-primary), var(--lp-amber));
}

.badge-copy {
  gap: 1px;
}

.badge-label {
  color: var(--lp-t1);
  font-size: 12.5px;
  font-weight: 500;
}

.badge-sub {
  color: var(--lp-t3);
  font-size: 10.5px;
}

.section-h {
  margin-bottom: 12px;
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

.story-section {
  position: relative;
  overflow: hidden;
  padding: 80px 24px;
  border-top: 1px solid var(--lp-b);
  background: var(--lp-card);
}

.story-inner {
  position: relative;
  max-width: 1260px;
  min-height: 540px;
  margin: 0 auto;
}

.hub-spoke-container {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 540px;
}

.story-hub {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 3;
  width: 100%;
  max-width: 460px;
  padding: 10px;
  text-align: center;
  transform: translate(-50%, -50%);
}

.story-hub .section-h {
  max-width: 420px;
  margin: 0 auto 18px;
  font-size: clamp(30px, 3.8vw, 46px);
}

.story-hub .section-sub {
  max-width: 380px;
  margin: 0 auto;
  color: var(--lp-t2);
  font-size: clamp(15px, 1.4vw, 18px);
}

.capture-node {
  position: absolute;
  z-index: 3;
  display: grid;
  width: 236px;
  grid-template-columns: 40px 1fr;
  align-items: center;
  column-gap: 14px;
  overflow: hidden;
  padding: 16px 18px 16px 16px;
  border: 1px solid rgba(255, 255, 255, 0.085);
  border-left: 2px solid var(--nc);
  border-radius: 8px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.052), rgba(255, 255, 255, 0.026)),
    rgba(255, 255, 255, 0.018);
  box-shadow:
    0 18px 42px rgba(0, 0, 0, 0.28),
    inset 0 1px 0 rgba(255, 255, 255, 0.055);
  cursor: default;
  transition: border-color 0.2s var(--lp-ease), background 0.2s var(--lp-ease);
}

.capture-node:hover {
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.064), rgba(255, 255, 255, 0.03)),
    var(--ng);
  border-color: rgba(255, 255, 255, 0.13);
  border-left-color: var(--nc);
}

.spoke-l1 {
  top: 4%;
  left: 7%;
  --mobile-order: 1;
  --nc: var(--lp-primary);
  --ng: rgba(59, 130, 246, 0.13);
}

.spoke-l2 {
  top: 50%;
  left: 5%;
  --mobile-order: 2;
  --nc: var(--lp-amber);
  --ng: rgba(230, 162, 60, 0.13);
  transform: translateY(-50%);
}

.spoke-l3 {
  top: 84%;
  left: 7%;
  --mobile-order: 3;
  --nc: var(--lp-teal);
  --ng: rgba(61, 191, 168, 0.13);
}

.spoke-r1 {
  top: 4%;
  right: 7%;
  --mobile-order: 5;
  --nc: var(--lp-green);
  --ng: rgba(82, 201, 122, 0.13);
}

.spoke-r2 {
  top: 50%;
  right: 5%;
  --mobile-order: 6;
  --nc: var(--lp-rose);
  --ng: rgba(224, 92, 122, 0.13);
  transform: translateY(-50%);
}

.spoke-r3 {
  top: 84%;
  right: 7%;
  --mobile-order: 7;
  --nc: var(--lp-gold);
  --ng: rgba(201, 169, 110, 0.13);
}

.node-icon-wrap {
  display: flex;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: color-mix(in srgb, var(--nc) 15%, rgba(255, 255, 255, 0.035));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07);
}

.node-icon {
  width: 18px;
  height: 18px;
  color: var(--nc);
}

.node-content {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
}

.capture-label {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: -0.015em;
  line-height: 1.2;
}

.capture-note {
  overflow: hidden;
  color: rgba(240, 238, 233, 0.55);
  font-family: var(--lp-body);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spoke-connectors {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.spoke-connectors line {
  stroke: rgba(255, 255, 255, 0.1);
  stroke-dasharray: 4 7;
  stroke-width: 1px;
}

.timeline-section,
.features-section,
.for-section {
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
.footer-inner {
  max-width: var(--lp-max);
  margin: 0 auto;
}

.tl-top {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr 1fr;
  gap: 60px;
  margin-bottom: 52px;
  text-align: right;
}

.tl-top .section-sub {
  justify-self: end;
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

.features-header {
  margin-bottom: 52px;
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

.trust-header {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(280px, 0.7fr);
  align-items: end;
  gap: 56px;
  margin-bottom: 44px;
}

.trust-header .section-h,
.trust-header .section-sub {
  margin-bottom: 0;
}

.trust-panel {
  display: grid;
  grid-template-columns: minmax(260px, 0.75fr) minmax(0, 1.25fr);
  overflow: hidden;
  border: 1px solid var(--lp-b);
  border-radius: var(--lp-rxl);
  background: var(--lp-card);
}

.trust-anchor {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 36px;
  min-height: 100%;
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
  margin-bottom: 10px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(22px, 2.2vw, 30px);
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.12;
}

.trust-anchor-copy {
  color: var(--lp-t2);
  font-family: var(--lp-body);
  font-size: 14px;
  line-height: 1.65;
}

.trust-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.trust-item {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 14px;
  min-height: 140px;
  padding: 28px;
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
  width: 20px;
  height: 20px;
  margin-top: 2px;
  color: var(--lp-primary);
}

.trust-item h3 {
  margin-bottom: 8px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 17px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.trust-item p {
  color: var(--lp-t2);
  font-family: var(--lp-body);
  font-size: 13.5px;
  line-height: 1.55;
}

.final-cta {
  position: relative;
  overflow: hidden;
  padding: 120px 36px;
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
  max-width: 560px;
  margin: 0 auto;
}

.final-cta h2 {
  margin-bottom: 14px;
  color: var(--lp-t1);
  font-size: clamp(32px, 4.5vw, 60px);
}

.final-cta .sub {
  margin-bottom: 44px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: clamp(15px, 1.5vw, 18px);
  font-style: italic;
  font-weight: 300;
}

.final-btns {
  align-items: center;
  justify-content: center;
  margin-bottom: 14px;
}

.final-primary {
  padding: 14px 30px;
  border-radius: 50px;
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
  gap: 22px;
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
  opacity: 0;
  transform: translateY(20px);
  transition: opacity 0.7s var(--lp-ease), transform 0.7s var(--lp-ease);
}

.reveal.in {
  opacity: 1;
  transform: none;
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

/* ── Tribe line ──────────────────────────────── */
.hero-tribe {
  margin-top: -4px;
  margin-bottom: 32px;
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 13px;
  font-style: italic;
  letter-spacing: 0.01em;
}

/* ── Hero dashboard mockup ───────────────────── */
.mock-dash {
  width: 100%;
  padding: 20px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mock-dash-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: var(--lp-sans);
  font-size: 11px;
  color: var(--lp-t3);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.mock-dash-streak {
  color: var(--lp-amber);
  font-size: 12px;
  font-weight: 600;
}

.mock-dash-mood,
.mock-dash-entry,
.mock-dash-habits {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.mock-mood-label,
.mock-entry-label {
  font-family: var(--lp-sans);
  font-size: 10.5px;
  color: var(--lp-t3);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.mock-mood-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.mock-mood-pill {
  padding: 4px 10px;
  border: 1px solid var(--lp-b);
  border-radius: 20px;
  font-family: var(--lp-sans);
  font-size: 11.5px;
  color: var(--lp-t2);
  background: var(--lp-raise);
}

.mock-mood-pill.active {
  border-color: var(--lp-primary);
  background: var(--lp-primary-d);
  color: var(--lp-primary-b);
}

.mock-entry-box {
  padding: 8px 10px;
  border: 1px solid var(--lp-bm);
  border-radius: 8px;
  background: var(--lp-input);
  font-family: var(--lp-sans);
  font-size: 12px;
  color: var(--lp-t2);
}

.mock-entry-cursor::after {
  content: '';
  display: inline-block;
  width: 2px;
  height: 11px;
  background: var(--lp-primary);
  margin-left: 1px;
  vertical-align: middle;
  animation: blink 1.1s step-end infinite;
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

.mock-habit {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--lp-sans);
  font-size: 12px;
  color: var(--lp-t2);
}

.mock-habit.done {
  color: var(--lp-t1);
}

.mock-habit-check {
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  background: var(--lp-green);
  color: #0a0a0c;
  font-size: 10px;
  font-weight: 700;
  flex-shrink: 0;
}

.mock-habit-empty {
  width: 18px;
  height: 18px;
  border: 1px solid var(--lp-b);
  border-radius: 5px;
  flex-shrink: 0;
}

/* ── Feature mockups ─────────────────────────── */
.mock-journey {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  padding: 18px 20px;
}

.mock-journey-tag {
  font-family: var(--lp-sans);
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--lp-rose);
}

.mock-journey-card {
  border: 1px solid var(--lp-bm);
  border-left: 2px solid var(--lp-rose);
  border-radius: 8px;
  padding: 14px 16px;
  background: var(--lp-card2);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mock-journey-date {
  font-family: var(--lp-sans);
  font-size: 10.5px;
  color: var(--lp-t3);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.mock-journey-body {
  font-family: var(--lp-display);
  font-size: 13px;
  font-style: italic;
  color: var(--lp-t1);
  line-height: 1.5;
}

.mock-journey-meta {
  display: flex;
  gap: 10px;
}

.mock-j-mood,
.mock-j-habit {
  font-family: var(--lp-sans);
  font-size: 11px;
  color: var(--lp-t3);
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--lp-raise);
}

.mock-journey-label {
  font-family: var(--lp-sans);
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--lp-t3);
  text-align: center;
}

.mock-feat-dash {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 16px 20px;
}

.mock-feat-row {
  display: grid;
  grid-template-columns: 10px 1fr auto;
  align-items: center;
  gap: 10px;
  font-family: var(--lp-sans);
  font-size: 12px;
  color: var(--lp-t1);
}

.mock-feat-row.dim {
  color: var(--lp-t3);
}

.mock-feat-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1px solid var(--lp-b);
  flex-shrink: 0;
}

.mock-feat-dot.blue { background: var(--lp-primary); border-color: transparent; }
.mock-feat-dot.green { background: var(--lp-green); border-color: transparent; }
.mock-feat-dot.amber { background: var(--lp-amber); border-color: transparent; }

.mock-feat-check {
  color: var(--lp-green);
  font-size: 12px;
}

.mock-journal {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  padding: 18px 20px;
}

.mock-j-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mock-j-title {
  font-family: var(--lp-display);
  font-size: 14px;
  font-weight: 500;
  color: var(--lp-t1);
}

.mock-j-pill {
  padding: 3px 9px;
  border-radius: 20px;
  background: var(--lp-raise);
  border: 1px solid var(--lp-bm);
  font-family: var(--lp-sans);
  font-size: 11px;
  color: var(--lp-t2);
}

.mock-j-lines {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.mock-j-line {
  height: 10px;
  border-radius: 4px;
  background: var(--lp-raise);
}

.mock-j-line.full { width: 100%; }
.mock-j-line.half { width: 58%; }

.mock-habits {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  padding: 18px 20px;
}

.mock-habits-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mock-habits-name {
  font-family: var(--lp-sans);
  font-size: 11px;
  color: var(--lp-t3);
}

.mock-habits-bar {
  height: 8px;
  border-radius: 4px;
  background: linear-gradient(90deg, var(--lp-primary), var(--lp-teal));
  display: block;
}

/* ── Final pricing signal ────────────────────── */
.final-pricing {
  margin-bottom: 14px;
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
}

.final-compare {
  color: var(--lp-primary-b);
  font-size: 13px;
  transition: color 0.2s;
}

.final-compare:hover,
.final-compare:focus-visible {
  color: var(--lp-t1);
}

/* ── Feature ph height for new mockups ─────── */
.feature-ph-inner {
  height: auto;
  min-height: 180px;
  padding: 0;
  align-items: stretch;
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

  .hero-badge-float,
  .hero-badge-float2 {
    display: none;
  }

  .hero-ph {
    aspect-ratio: 16 / 9;
  }
}

@media (max-width: 860px) {
  .story-section {
    padding: 80px 24px;
  }

  .story-inner {
    min-height: unset;
  }

  .hub-spoke-container {
    display: flex;
    height: auto;
    flex-direction: column;
    gap: 8px;
  }

  .story-hub {
    position: static;
    order: 4;
    max-width: 460px;
    margin: 0 auto;
    padding: 0 0 20px;
    transform: none;
  }

  .capture-node {
    position: static;
    display: flex;
    width: 100%;
    max-width: 360px;
    align-items: center;
    gap: 14px;
    margin: 0 auto;
    padding: 14px 16px;
    border-left-width: 2px;
    order: var(--mobile-order);
    transform: none !important;
  }

  .node-content {
    gap: 4px;
  }

  .capture-label {
    font-size: 15px;
  }

  .capture-note {
    font-size: 12.5px;
    white-space: normal;
  }

  .capture-node:hover {
    transform: none !important;
  }

  .spoke-connectors {
    display: none;
  }

  .tl-top,
  .feature-row {
    grid-template-columns: 1fr;
  }

  .feature-desc {
    text-align: left;
  }

  .tl-top,
  .tl-top .section-sub {
    justify-self: start;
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

@media (max-width: 760px) {
  .trust-header,
  .trust-panel,
  .trust-list {
    grid-template-columns: 1fr;
  }

  .trust-header {
    gap: 18px;
    margin-bottom: 30px;
  }

  .trust-panel {
    border-radius: 20px;
  }

  .trust-anchor {
    border-right: 0;
    border-bottom: 1px solid var(--lp-b);
  }

  .trust-item,
  .trust-item:nth-child(2n) {
    min-height: 0;
    border-left: 0;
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
    display: none;
  }

  .btn {
    padding: 7px 12px;
    font-size: 12.5px;
  }

  .hero,
  .timeline-section,
  .features-section,
  .for-section,
  .final-cta,
  .footer {
    padding-right: 20px;
    padding-left: 20px;
  }

  .hero {
    min-height: 100svh;
    padding-top: 94px;
    padding-bottom: 56px;
  }

  .hero-h1 {
    font-size: clamp(42px, 13vw, 54px);
  }

  .feature-title-row {
    grid-template-columns: 1fr;
    align-items: start;
    gap: 8px;
  }

  .feature-tag {
    justify-self: start;
  }

  .app-btns,
  .final-btns {
    flex-direction: column;
    align-items: stretch;
  }

  .store-btn {
    justify-content: center;
  }

  .platform-or {
    max-width: 340px;
  }

  .ph-wide {
    height: 280px;
  }

  .trust-anchor,
  .trust-item {
    padding: 24px;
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

  .reveal {
    opacity: 1;
    transform: none;
  }

  .stars {
    transition: none;
  }
}
</style>
