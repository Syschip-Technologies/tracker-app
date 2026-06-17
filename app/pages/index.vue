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
const starsReady = ref(false)

let revealObserver: IntersectionObserver | null = null
let connectorFrameId: number | null = null
let starFrameId: number | null = null
let lastStarFrameTime = 0
let starMotionQuery: MediaQueryList | null = null
let cleanupStarResize: (() => void) | null = null

const navLinks = [
  { label: "Why it's different", to: '#story' },
  { label: 'Timeline', to: '#timeline' },
  { label: 'Features', to: '#features' },
  { label: "Who it's for", to: '#for' }
]

const storyNodes = [
  {
    key: 'l1',
    sideClass: 'spoke-l1',
    label: 'Timeline',
    note: 'Your life across years',
    icon: 'clock'
  },
  {
    key: 'l2',
    sideClass: 'spoke-l2',
    label: 'Habits',
    note: 'Streaks with context',
    icon: 'habit'
  },
  {
    key: 'l3',
    sideClass: 'spoke-l3',
    label: 'Mood',
    note: 'How you felt',
    icon: 'heart'
  },
  {
    key: 'r1',
    sideClass: 'spoke-r1',
    label: 'Milestones',
    note: 'Moments that mattered',
    icon: 'star'
  },
  {
    key: 'r2',
    sideClass: 'spoke-r2',
    label: 'Media',
    note: 'Photos & videos',
    icon: 'image'
  },
  {
    key: 'r3',
    sideClass: 'spoke-r3',
    label: 'Journal',
    note: 'Daily reflections',
    icon: 'pen'
  }
]

const features = [
  {
    number: '01',
    titleStart: 'Capture today',
    titleEm: 'quickly.',
    desc:
      'A command center for your life. Log anything in seconds — journal entry, habit check, or a moment worth keeping. One calm screen, every morning.',
    tag: 'Daily Command Center',
    tagClass: 'tag-p',
    preview: 'Dashboard Preview',
    reverse: false,
    icon: 'dashboard'
  },
  {
    number: '02',
    titleStart: 'Write. Reflect.',
    titleEm: 'Revisit.',
    desc:
      "A calendar view of your entries — every day a tile, every month a chapter. Your thoughts become a living archive you'll actually want to return to.",
    tag: 'Journal',
    tagClass: 'tag-g',
    preview: 'Journal View Preview',
    reverse: true,
    icon: 'journal'
  },
  {
    number: '03',
    titleStart: 'See your life',
    titleEm: 'in chapters.',
    desc:
      'Track what matters with context. Streaks and history — with the story behind the data. Habits become part of your narrative, not just numbers.',
    tag: 'Habits & Patterns',
    tagClass: 'tag-a',
    preview: 'Habits View Preview',
    reverse: false,
    icon: 'pulse'
  }
]

const personas = [
  {
    number: '01',
    icon: 'pencil',
    title: 'The Reflective Journaler',
    desc:
      'You write to understand yourself. You want entries that connect into chapters, not scatter into the void of an endless scroll.',
    tag: 'Daily capture',
    accentClass: 'persona-accent-p',
    tagClass: 'ptag-p'
  },
  {
    number: '02',
    icon: 'chart',
    title: 'The Self-Tracker',
    desc:
      'Habits and patterns matter to you — but you need the context behind the numbers, not just streaks. Data with a story.',
    tag: 'Habits + patterns',
    accentClass: 'persona-accent-g',
    tagClass: 'ptag-g'
  },
  {
    number: '03',
    icon: 'film',
    title: 'The Memory-Keeper',
    desc:
      'You care about remembering — the trips, turning points, ordinary weeks that somehow mattered. Your life deserves an archive.',
    tag: 'Timeline + memories',
    accentClass: 'persona-accent-r',
    tagClass: 'ptag-r'
  }
]

type HeroStar = {
  id: number
  depthClass: string
  xRatio: number
  yRatio: number
  size: number
  speed: number
  drift: number
  glow: number
  baseOpacity: number
  twinkleRate: number
  twinklePhase: number
}

const createHeroStars = (): HeroStar[] => {
  let seed = 230617
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }

  return Array.from({ length: 96 }, (_, index) => {
    const depthRoll = random()
    const depth = depthRoll < 0.42 ? 0 : depthRoll < 0.78 ? 1 : 2

    const size = depth === 0
      ? 0.7 + random() * 0.45
      : depth === 1
        ? 1 + random() * 0.7
        : 1.45 + random() * 1.05
    const speed = depth === 0
      ? 7 + random() * 8
      : depth === 1
        ? 14 + random() * 13
        : 24 + random() * 22
    const baseOpacity = depth === 0
      ? 0.1 + random() * 0.12
      : depth === 1
        ? 0.18 + random() * 0.2
        : 0.3 + random() * 0.26
    const glow = depth === 0
      ? 2 + random() * 3.5
      : depth === 1
        ? 4 + random() * 6
        : 7 + random() * 10
    const drift = depth === 0
      ? 1 + random() * 2
      : depth === 1
        ? 2 + random() * 4
        : 4 + random() * 7

    return {
      id: index,
      depthClass: `hero-star-depth-${depth}`,
      xRatio: random(),
      yRatio: random(),
      size,
      speed,
      drift,
      glow,
      baseOpacity,
      twinkleRate: 0.7 + random() * 1.6,
      twinklePhase: random() * Math.PI * 2
    }
  })
}

const heroStars = createHeroStars()

type AnimatedHeroStar = HeroStar & {
  element: HTMLElement
  xPx: number
  yPx: number
  heroHeight: number
}

let animatedHeroStars: AnimatedHeroStar[] = []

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

  const placements: Record<string, { startX: number, startY: number }> = {
    l1: {
      startX: hRect.left - cRect.left + hRect.width * 0.25,
      startY: hRect.top - cRect.top + 8
    },
    l2: {
      startX: hRect.left - cRect.left + 8,
      startY: hRect.top - cRect.top + hRect.height / 2
    },
    l3: {
      startX: hRect.left - cRect.left + hRect.width * 0.25,
      startY: hRect.bottom - cRect.top - 8
    },
    r1: {
      startX: hRect.left - cRect.left + hRect.width * 0.75,
      startY: hRect.top - cRect.top + 8
    },
    r2: {
      startX: hRect.right - cRect.left - 8,
      startY: hRect.top - cRect.top + hRect.height / 2
    },
    r3: {
      startX: hRect.left - cRect.left + hRect.width * 0.75,
      startY: hRect.bottom - cRect.top - 8
    }
  }

  storyNodes.forEach(({ key }) => {
    const tile = pageEl.value?.querySelector<HTMLElement>(`#tile-${key}`)
    const line = pageEl.value?.querySelector<SVGLineElement>(`#line-${key}`)
    const placement = placements[key]
    if (!tile || !line || !placement) return

    const tRect = tile.getBoundingClientRect()
    const sx = placement.startX
    const sy = placement.startY
    const tcx = tRect.left - cRect.left + tRect.width / 2
    const tcy = tRect.top - cRect.top + tRect.height / 2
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

const syncHeroStarElements = () => {
  const starsRoot = pageEl.value?.querySelector<HTMLElement>('.stars')
  if (!starsRoot) return

  const starElements = Array.from(starsRoot.querySelectorAll<HTMLElement>('.hero-star'))
  const heroWidth = starsRoot.clientWidth
  const heroHeight = starsRoot.clientHeight

  animatedHeroStars = heroStars.map((star, index) => {
    const element = starElements[index]
    if (!element) return null

    const existing = animatedHeroStars[index]

    return {
      ...star,
      element,
      xPx: heroWidth * star.xRatio,
      yPx: existing?.yPx ?? heroHeight * star.yRatio,
      heroHeight
    }
  }).filter((star): star is AnimatedHeroStar => star !== null)

  starsReady.value = animatedHeroStars.length > 0
}

const paintHeroStars = (time: number, moveStars: boolean) => {
  const deltaSeconds = lastStarFrameTime === 0 ? 0 : Math.min(0.05, (time - lastStarFrameTime) / 1000)

  animatedHeroStars.forEach((star) => {
    if (moveStars) {
      star.yPx -= star.speed * deltaSeconds
      if (star.yPx < -star.size * 3) {
        star.yPx = star.heroHeight + star.size * 3
      }
    }

    const glowWave = (Math.sin(time * 0.0012 * star.twinkleRate + star.twinklePhase) + 1) / 2
    const driftOffset = Math.sin(time * 0.00032 * star.twinkleRate + star.twinklePhase) * star.drift
    const opacity = star.baseOpacity * (0.58 + glowWave * 0.64)
    const glow = star.glow * (0.72 + glowWave * 0.8)

    star.element.style.transform = `translate3d(${(star.xPx + driftOffset).toFixed(2)}px, ${star.yPx.toFixed(2)}px, 0)`
    star.element.style.opacity = opacity.toFixed(3)
    star.element.style.boxShadow = `0 0 ${glow.toFixed(2)}px rgba(255,255,255,${Math.min(0.94, opacity + 0.18).toFixed(3)})`
  })

  lastStarFrameTime = time
}

const stepHeroStars = (time: number) => {
  paintHeroStars(time, true)
  starFrameId = requestAnimationFrame(stepHeroStars)
}

const startHeroStarAnimation = () => {
  stopHeroStarAnimation()
  syncHeroStarElements()

  if (!animatedHeroStars.length) return

  if (starMotionQuery?.matches) {
    paintHeroStars(0, false)
    return
  }

  starFrameId = requestAnimationFrame(stepHeroStars)
}

const handleHeroStarMotionChange = () => {
  startHeroStarAnimation()
}

onMounted(async () => {
  starMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  handleScroll()
  window.addEventListener('scroll', handleScroll, { passive: true })
  window.addEventListener('resize', scheduleConnectorUpdate, { passive: true })
  starMotionQuery.addEventListener('change', handleHeroStarMotionChange)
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
  starMotionQuery?.removeEventListener('change', handleHeroStarMotionChange)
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
        <img class="logo-mark" src="/icon-192.png" alt="" width="192" height="192" aria-hidden="true">
        All My Days
      </NuxtLink>
      <div class="nav-links" aria-label="Page sections">
        <NuxtLink v-for="link in navLinks" :key="link.to" :to="link.to">
          {{ link.label }}
        </NuxtLink>
      </div>
      <div class="nav-right">
        <NuxtLink to="/login" class="nav-signin">Sign in</NuxtLink>
        <NuxtLink to="/login?tab=signup" class="btn btn-p">Start Free →</NuxtLink>
      </div>
    </nav>

    <main>
      <section class="hero">
        <div class="stars" :class="{ 'stars-ready': starsReady }" aria-hidden="true">
          <span
            v-for="star in heroStars"
            :key="star.id"
            class="hero-star"
            :class="star.depthClass"
            :style="{
              width: `${star.size.toFixed(2)}px`,
              height: `${star.size.toFixed(2)}px`
            }"
          />
        </div>

        <div class="hero-inner">
          <div>
            <h1 class="hero-h1 reveal">
              Your life,<br>
              <em>visualized through time.</em>
            </h1>
            <p class="hero-body reveal d1">
              All My Days captures the beautiful moments of your life — your thoughts, habits,
              media, milestones — and weaves them into a visual narrative across years.
            </p>
            <div class="platform-block reveal d2">
              <NuxtLink to="/login?tab=signup" class="cta-primary">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
                Start Free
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
            <div class="hero-ph">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <path d="M8 21h8m-4-4v4" />
              </svg>
              App Preview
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
                <svg v-if="node.icon === 'clock'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <svg v-else-if="node.icon === 'habit'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" />
                  <path d="M12 6v6l4 2" />
                  <path d="M16.24 7.76a6 6 0 1 0 0 8.49" />
                </svg>
                <svg v-else-if="node.icon === 'heart'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <svg v-else-if="node.icon === 'star'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
                <svg v-else-if="node.icon === 'image'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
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
                You just can't see it yet. All My Days is your private archive — one place for
                everything worth keeping.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="timeline" class="timeline-section">
        <div class="tl-inner">
          <div class="tl-top">
            <div>
              <h2 class="section-h reveal">The <em>Life Timeline.</em></h2>
            </div>
            <p class="section-sub reveal d2">
              Zoom out from the daily noise. See your memories, phases, milestones, and turning
              points arranged across decades — not a feed, but a story with chapters.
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
                <span class="feature-num">{{ feature.number }}</span>
                <div class="feature-title">
                  {{ feature.titleStart }} <em>{{ feature.titleEm }}</em>
                </div>
                <div class="feature-desc">{{ feature.desc }}</div>
                <span class="feature-tag" :class="feature.tagClass">{{ feature.tag }}</span>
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
          <div class="for-header">
            <h2 class="section-h reveal">
              Built for people who take<br><em>their inner life seriously.</em>
            </h2>
          </div>
          <div class="persona-list reveal d2">
            <div v-for="persona in personas" :key="persona.number" class="persona-item">
              <div class="persona-accent" :class="persona.accentClass" />
              <div class="persona-index">
                <span class="persona-num">{{ persona.number }}</span>
                <div class="persona-icon-wrap" aria-hidden="true">
                  <svg v-if="persona.icon === 'pencil'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                  <svg v-else-if="persona.icon === 'chart'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 3v18h18" />
                    <path d="m19 9-5 5-4-4-3 3" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4" />
                  </svg>
                </div>
              </div>
              <div class="persona-body">
                <div class="persona-title">{{ persona.title }}</div>
                <div class="persona-desc">{{ persona.desc }}</div>
              </div>
              <span class="persona-tag" :class="persona.tagClass">{{ persona.tag }}</span>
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
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
              Start Free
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
          <p class="final-coming reveal d3">macOS & Windows apps coming soon</p>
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
  padding: 7px 15px;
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
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.3s ease;
}

.stars.stars-ready {
  opacity: 1;
}

.stars::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 45%, transparent 0 34%, rgba(10, 10, 12, 0.42) 72%),
    linear-gradient(90deg, rgba(10, 10, 12, 0.16), transparent 26%, transparent 74%, rgba(10, 10, 12, 0.2));
}

.hero-star {
  position: absolute;
  display: block;
  top: 0;
  left: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  opacity: 0;
  will-change: transform, opacity, box-shadow;
  transform: translate3d(0, 0, 0);
}

.hero-star-depth-0 {
  filter: blur(0.15px);
}

.hero-star-depth-1 {
  filter: blur(0.05px);
}

.hero-star-depth-2 {
  background: rgba(255, 255, 255, 0.96);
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
  width: 216px;
  grid-template-columns: 32px 1fr;
  align-items: center;
  column-gap: 16px;
  overflow: hidden;
  padding: 16px 18px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-top-width: 2.5px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  cursor: default;
  transition: transform 0.26s var(--lp-ease), box-shadow 0.26s var(--lp-ease), background 0.26s var(--lp-ease);
}

.capture-node:hover {
  background: var(--ng);
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(255, 255, 255, 0.06);
  transform: translateY(-4px);
}

.spoke-l1 {
  top: 4%;
  left: 7%;
  --mobile-order: 1;
  --nc: var(--lp-primary);
  --ng: rgba(59, 130, 246, 0.13);
  border-top-color: var(--lp-primary);
}

.spoke-l2 {
  top: 50%;
  left: 5%;
  --mobile-order: 2;
  --nc: var(--lp-amber);
  --ng: rgba(230, 162, 60, 0.13);
  border-top-color: var(--lp-amber);
  transform: translateY(-50%);
}

.spoke-l3 {
  top: 84%;
  left: 7%;
  --mobile-order: 3;
  --nc: var(--lp-teal);
  --ng: rgba(61, 191, 168, 0.13);
  border-top-color: var(--lp-teal);
}

.spoke-r1 {
  top: 4%;
  right: 7%;
  --mobile-order: 5;
  --nc: var(--lp-green);
  --ng: rgba(82, 201, 122, 0.13);
  border-top-color: var(--lp-green);
}

.spoke-r2 {
  top: 50%;
  right: 5%;
  --mobile-order: 6;
  --nc: var(--lp-rose);
  --ng: rgba(224, 92, 122, 0.13);
  border-top-color: var(--lp-rose);
  transform: translateY(-50%);
}

.spoke-r3 {
  top: 84%;
  right: 7%;
  --mobile-order: 7;
  --nc: var(--lp-gold);
  --ng: rgba(201, 169, 110, 0.13);
  border-top-color: var(--lp-gold);
}

.spoke-l2:hover,
.spoke-r2:hover {
  transform: translateY(calc(-50% - 4px));
}

.node-icon-wrap {
  display: flex;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
}

.node-icon-wrap svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--nc);
  stroke-width: 1.9;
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
  font-size: 14px;
  font-weight: 500;
  letter-spacing: -0.015em;
  line-height: 1.2;
}

.capture-note {
  overflow: hidden;
  color: rgba(240, 238, 233, 0.55);
  font-family: var(--lp-body);
  font-size: 12px;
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
  align-items: end;
  grid-template-columns: 1fr 1fr;
  gap: 60px;
  margin-bottom: 52px;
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

.feature-num {
  display: block;
  margin-bottom: 16px;
  color: var(--lp-sand);
  font-family: var(--lp-display);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  opacity: 0.5;
}

.feature-title {
  margin-bottom: 10px;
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
  font-size: 14px;
  line-height: 1.65;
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
  margin-top: 12px;
  padding: 3px 9px;
  border-radius: 4px;
  font-family: var(--lp-sans);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.tag-p,
.ptag-p {
  background: var(--lp-primary-d);
  color: var(--lp-primary);
}

.tag-g,
.ptag-g {
  background: rgba(82, 201, 122, 0.1);
  color: var(--lp-green);
}

.tag-a {
  background: rgba(230, 162, 60, 0.1);
  color: var(--lp-amber);
}

.for-section {
  padding: 100px 36px;
  background: var(--lp-bg);
}

.for-header {
  margin-bottom: 48px;
}

.persona-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  overflow: hidden;
  border: 1px solid var(--lp-b);
  border-radius: var(--lp-rxl);
}

.persona-item {
  position: relative;
  display: grid;
  align-items: center;
  grid-template-columns: 80px 1fr auto;
  gap: 32px;
  padding: 32px 36px;
  background: var(--lp-card);
  cursor: default;
  transition: background 0.25s;
}

.persona-item:hover {
  background: var(--lp-card2);
}

.persona-item + .persona-item {
  border-top: 1px solid var(--lp-b);
}

.persona-accent {
  position: absolute;
  top: 20%;
  bottom: 20%;
  left: 0;
  width: 2px;
  border-radius: 0 2px 2px 0;
  transition: opacity 0.25s;
}

.persona-item:hover .persona-accent {
  opacity: 1;
}

.persona-accent-p {
  background: var(--lp-primary);
  opacity: 0.4;
}

.persona-accent-g {
  background: var(--lp-green);
  opacity: 0.4;
}

.persona-accent-r {
  background: var(--lp-rose);
  opacity: 0.4;
}

.persona-index {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.persona-num {
  color: var(--lp-t3);
  font-family: var(--lp-display);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.05em;
}

.persona-icon-wrap {
  display: flex;
  width: 44px;
  height: 44px;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--lp-b);
  border-radius: 12px;
  background: var(--lp-raise);
  color: color-mix(in srgb, var(--lp-primary) 62%, var(--lp-t2));
}

.persona-icon-wrap svg {
  width: 20px;
  height: 20px;
}

.persona-title {
  margin-bottom: 6px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.02em;
}

.persona-desc {
  max-width: 540px;
  color: var(--lp-t2);
  font-family: var(--lp-body);
  font-size: 14px;
  line-height: 1.6;
}

.persona-tag {
  display: inline-block;
  align-self: center;
  padding: 5px 12px;
  border-radius: 6px;
  font-family: var(--lp-sans);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  white-space: nowrap;
}

.ptag-r {
  background: rgba(224, 92, 122, 0.1);
  color: var(--lp-rose);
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
    max-width: 340px;
    align-items: center;
    gap: 14px;
    margin: 0 auto;
    padding: 12px 16px;
    border-top-width: 1px;
    border-left-width: 2.5px;
    order: var(--mobile-order);
    transform: none !important;
  }

  .node-icon-wrap {
    opacity: 0.5;
  }

  .node-content {
    gap: 2px;
  }

  .capture-label {
    font-size: 13.5px;
  }

  .capture-note {
    font-size: 11px;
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

@media (max-width: 700px) {
  .persona-item {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .persona-index {
    flex-direction: row;
    align-items: center;
  }

  .persona-tag {
    align-self: auto;
    width: fit-content;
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

  .persona-list {
    border-radius: 20px;
  }

  .persona-item {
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
