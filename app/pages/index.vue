<script setup lang="ts">
definePageMeta({ layout: false, ssr: true })

useHead({
  title: 'All My Days — Your private life archive',
  htmlAttrs: {
    class: 'landing-html',
    style: 'background:#0a0a0c'
  },
  bodyAttrs: {
    class: 'landing-body',
    style: 'background:#0a0a0c'
  },
  meta: [
    {
      name: 'description',
      content:
        'Log your mood, tick a habit, write one line — in under 20 seconds. All My Days turns scattered moments into a private life archive that gets better over time.'
    },
    { property: 'og:title', content: 'All My Days — Your private life archive' },
    {
      property: 'og:description',
      content:
        'For people who believe their days are worth remembering. Start a private archive for your journal, habits, memories, and life timeline.'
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
  { label: 'Product', to: '#story' },
  { label: 'Timeline', to: '#timeline' },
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
    number: '04',
    titleStart: 'Rediscover what',
    titleEm: 'mattered.',
    desc:
      'From Your Journey brings back journal entries, habit milestones, media memories, and My Story moments when they are worth seeing again. The longer your archive grows, the more this surprises you. This is what Plus unlocks.',
    tag: 'From Your Journey',
    tagClass: 'tag-r',
    preview: 'Resurfacing Screenshot Placeholder',
    reverse: false,
    icon: 'journey'
  },
  {
    number: '01',
    titleStart: 'Capture today',
    titleEm: 'quickly.',
    desc:
      'Log your mood, tick a habit, write one line, or save a photo in under 20 seconds. One calm screen, every day.',
    tag: 'Daily Dashboard',
    tagClass: 'tag-p',
    preview: 'Daily Dashboard Screenshot Placeholder',
    reverse: false,
    icon: 'dashboard'
  },
  {
    number: '02',
    titleStart: 'Write. Reflect.',
    titleEm: 'Revisit.',
    desc:
      'A journal that captures the shape of your days — moods, tags, photos, videos and, of course, a focused space to just write.',
    tag: 'Journal',
    tagClass: 'tag-g',
    preview: 'Journal Screenshot Placeholder',
    reverse: true,
    icon: 'journal'
  },
  {
    number: '03',
    titleStart: 'Build a better',
    titleEm: 'you.',
    desc:
      'Track what matters with context. Streaks and history — with the story behind the data. Habits become part of your narrative, not just numbers.',
    tag: 'Habits & Patterns',
    tagClass: 'tag-a',
    preview: 'Habits Screenshot Placeholder',
    reverse: false,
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
      'AI features are opt-in. We never train on your data. Insights only process the data needed for the feature.'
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
            <h1 class="hero-h1 reveal in">
              You're already living<br>
              <em>a remarkable story.</em><br>
              <span class="hero-h1-dim">You just can't see it yet.</span>
            </h1>
            <p class="hero-body reveal d1 in">
              Log your mood, tick a habit, write one line — in under 20 seconds.
              Watch your days become a story you can actually revisit.
            </p>
            <p class="hero-tribe reveal d1 in">For people who believe their days are worth remembering.</p>
            <div class="platform-block reveal d2 in">
              <div class="hero-actions">
                <NuxtLink to="/login?tab=signup" class="cta-primary">
                  <span>Begin your timeline</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </NuxtLink>
              </div>
              <div class="hero-pricing">
                <span>Free to start.</span>
                <span>Plus from $5/month.</span>
                <span>Lifetime from $140.</span>
                <NuxtLink to="/pricing">Compare plans</NuxtLink>
              </div>
            </div>
          </div>

          <div class="hero-visual reveal d1 in">
            <div class="hero-ph">
              <div class="shot-label">Screenshot placeholder</div>
              <div class="shot-card shot-entry">
                <div class="shot-date">
                  <span>Jun</span>
                  <strong>23</strong>
                </div>
                <div class="shot-copy">
                  <strong class="shot-entry-title">Felt clear after a long walk.</strong>
                  <span class="shot-entry-copy">One line saved with today's mood and habits.</span>
                  <div class="shot-pills">
                    <span>Calm</span>
                    <span>Read</span>
                    <span>Walk</span>
                  </div>
                </div>
              </div>
              <div class="shot-card shot-habits">
                <div><span class="shot-check" /> Morning pages</div>
                <div><span class="shot-check" /> 30 min walk</div>
              </div>
              <div class="shot-card shot-memory">
                <span class="shot-memory-label">From 1 year ago</span>
                <strong>You felt the same before your first 5k.</strong>
              </div>
              <div class="shot-timeline" aria-hidden="true">
                <span />
                <span />
                <span class="active" />
                <span />
                <span class="warm" />
                <span />
              </div>
            </div>
            <div class="hero-badge-float2">
              <div class="streak-wrap">
                <div class="streak-num">47</div>
                <div class="streak-label">day streak 🔥</div>
              </div>
            </div>
            <div class="hero-badge-float">
              <div class="badge-icon" aria-hidden="true"> sunrise </div>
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
                Your tools each<br><em>hold a piece.</em>
              </h2>
              <p class="section-sub reveal d2">
                You already have a camera roll, a notes app, and a habit tracker. All My Days is
                where they become a story.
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
            <span class="ph-block-label">Timeline Screenshot Placeholder</span>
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
                  <svg v-if="feature.icon === 'dashboard'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="3" />
                    <line x1="3" y1="9" x2="21" y2="9" />
                    <line x1="9" y1="21" x2="9" y2="9" />
                  </svg>
                  <svg v-else-if="feature.icon === 'journal'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <svg v-else-if="feature.icon === 'journey'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                    <path d="M4 6.5C6.8 4.1 9.7 4 12 6.1s5.2 2 8-.4" />
                    <path d="M4 12c2.8-2.4 5.7-2.5 8-.4s5.2 2 8-.4" />
                    <path d="M4 17.5c2.8-2.4 5.7-2.5 8-.4s5.2 2 8-.4" />
                    <circle cx="12" cy="12" r="2.2" />
                  </svg>
                  <svg v-else width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                  </svg>
                  <span class="feature-ph-label">{{ feature.preview }}</span>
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
              Private enough for the things<br><em>you would not post anywhere else.</em>
            </h2>
            <p class="section-sub reveal d1">
              This category only works if the archive feels genuinely safe. Privacy is not footer copy here — it is a reason to start.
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
            Your days are passing. Some are worth keeping.
          </p>
          <p class="final-pricing reveal d1">Free to start. Plus from $5/month. Lifetime from $140.</p>
          <div class="final-btns reveal d2">
            <NuxtLink to="/login?tab=signup" class="cta-primary final-primary">
              <span>Start Free</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </NuxtLink>
            <NuxtLink to="/pricing" class="store-btn">Compare plans</NuxtLink>
          </div>
          <p class="final-coming reveal d3">iOS, Android, macOS, and Windows apps coming soon</p>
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
          <NuxtLink to="/pricing">Pricing</NuxtLink>
          <NuxtLink to="/privacy">Privacy</NuxtLink>
          <NuxtLink to="/terms">Terms</NuxtLink>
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
:global(html),
:global(body) {
  background: #0a0a0c;
}

:global(html.landing-html),
:global(body.landing-body) {
  background: #0a0a0c;
  background-color: #0a0a0c;
}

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
  font-size: clamp(42px, 4.4vw, 66px);
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1.1;
}

.hero-h1 em,
.section-h em,
.feature-title em,
.final-cta h2 em {
  color: var(--lp-primary);
}

.hero-h1-dim {
  color: var(--lp-t2);
}

.hero-body {
  max-width: 500px;
  margin-bottom: 14px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: clamp(15px, 1.5vw, 19px);
  font-style: normal;
  font-weight: 300;
  line-height: 1.6;
}

.hero-tribe {
  max-width: 500px;
  margin-bottom: 34px;
  color: var(--lp-gold);
  font-family: var(--lp-display);
  font-size: clamp(14.5px, 1.25vw, 17px);
  font-style: italic;
  font-weight: 300;
  line-height: 1.55;
}

.platform-block {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.hero-pricing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  color: rgba(240, 238, 233, 0.62);
  font-family: var(--lp-sans);
  font-size: 14px;
  line-height: 1.45;
}

.hero-pricing a {
  color: var(--lp-primary-b);
  text-decoration: none;
}

.hero-pricing a:hover,
.hero-pricing a:focus-visible {
  color: var(--lp-t1);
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

.hero-secondary {
  min-height: 47px;
  padding-inline: 18px;
  border-radius: 12px;
  font-weight: 500;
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
  align-items: stretch;
  justify-content: center;
  gap: 14px;
  overflow: hidden;
  border: 1px solid var(--lp-bm);
  border-radius: 20px;
  background: var(--lp-card);
  padding: 34px;
  box-shadow: 0 40px 80px rgba(0, 0, 0, 0.5);
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 12px;
  letter-spacing: 0;
  text-transform: none;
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

.shot-label {
  position: relative;
  z-index: 1;
  margin-bottom: -2px;
  color: rgba(240, 238, 233, 0.22);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-align: center;
  text-transform: uppercase;
}

.shot-card,
.shot-timeline {
  position: relative;
  z-index: 1;
  border: 1px solid var(--lp-b);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.035);
}

.shot-entry {
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr);
  gap: 14px;
  padding: 16px;
}

.shot-date {
  display: grid;
  min-height: 58px;
  place-items: center;
  border-radius: 12px;
  background: var(--lp-primary-d);
  color: var(--lp-primary);
}

.shot-date span {
  align-self: end;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
}

.shot-date strong {
  align-self: start;
  color: var(--lp-t1);
  font-size: 22px;
  line-height: 1;
}

.shot-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
}

.shot-entry-title {
  overflow: hidden;
  color: rgba(240, 238, 233, 0.88);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shot-entry-copy {
  overflow: hidden;
  color: rgba(240, 238, 233, 0.48);
  font-size: 11.5px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shot-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.shot-pills span {
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(59, 130, 246, 0.11);
  color: var(--lp-t2);
  font-size: 11px;
}

.shot-habits {
  display: grid;
  gap: 8px;
  padding: 12px 16px;
  color: var(--lp-t2);
  font-size: 12px;
}

.shot-habits div {
  display: flex;
  align-items: center;
  gap: 8px;
}

.shot-check {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--lp-green);
}

.shot-memory {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
}

.shot-memory-label {
  color: var(--lp-primary);
  font-size: 11px;
  font-weight: 600;
}

.shot-memory strong {
  color: var(--lp-t1);
  font-size: 13px;
  font-weight: 500;
}

.shot-timeline {
  display: flex;
  align-items: end;
  gap: 8px;
  height: 42px;
  padding: 9px 14px;
}

.shot-timeline span {
  flex: 1;
  min-width: 0;
  border-radius: 6px 6px 2px 2px;
  background: rgba(255, 255, 255, 0.12);
}

.shot-timeline span:nth-child(1) { height: 38%; }
.shot-timeline span:nth-child(2) { height: 55%; }
.shot-timeline span:nth-child(3) { height: 82%; }
.shot-timeline span:nth-child(4) { height: 48%; }
.shot-timeline span:nth-child(5) { height: 92%; }
.shot-timeline span:nth-child(6) { height: 62%; }

.shot-timeline .active {
  background: rgba(59, 130, 246, 0.58);
}

.shot-timeline .warm {
  background: rgba(230, 162, 60, 0.46);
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
  margin-bottom: 10px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: clamp(15px, 1.5vw, 18px);
  font-style: italic;
  font-weight: 300;
}

.final-pricing {
  margin-bottom: 36px;
  color: var(--lp-t3);
  font-family: var(--lp-sans);
  font-size: 13px;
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
  opacity: 1;
  transform: none;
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
