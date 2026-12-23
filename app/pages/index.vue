<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { APPS_LIVE, LANDING_MEDIA_AVAILABLE, SITE_NAME, SITE_ORIGIN, SITE_SUMMARY, STORE_LINKS, STORY_SCREENSHOT, siteUrl } from '~~/lib/marketing/site'

// Dark only (owner, 2026-10-29): forcing the mode keeps html class, scrollbars and Nuxt UI parts dark too.
// Its last section is tone-b, so the footer takes tone-a (layouts/landing.vue).
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark', footerTone: 'a' })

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

// Store listings (T0046, T0044) live in lib/marketing/site.ts. The page launches with the apps (owner, 2026-11-09):
// set both links when the listings are public, and the hero, FAQ and comparison pages switch together.
const appsLive = APPS_LIVE

const TRIAL_DAYS = TRIAL_DURATION_DAYS
const trialNote = `${TRIAL_DAYS} days of Pro free. No card needed.`
const heroDescription = [
  'Memories, photos, journal and habits, together and private,',
  'on one beautiful timeline of your life.'
]
const siteDescription = heroDescription.join(' ')

// Trial buttons carry the visit's entry and their own placement into signup (consent-free totals).
const { signupLink } = usePublicFunnel()

// The site's entity for search and AI answers: who publishes it and what the product is.
usePublicPageSeo({
  path: '/',
  title: 'All My Days — Your private life archive',
  ogTitle: 'All My Days — 4,000 weeks in a life. Keep your best moments.',
  description: siteDescription,
  jsonLd: [
    { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: siteUrl('/'), logo: `${SITE_ORIGIN}/icon-512.png` },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: siteUrl('/'), description: SITE_SUMMARY }
  ]
})

// SSR content stays visible; reveal effects hide off-screen sections only once the observer is live.
const revealReady = ref(false)
const pageEl = ref<HTMLElement | null>(null)

let revealObserver: IntersectionObserver | null = null

// The demo account's My Story on the web with the native app's own My Story in a phone beside its lower-right edge
// (web and phones at a glance; design/video/capture/landing-media.sh). At phone widths the phone stands alone,
// rising from the hero's lower edge (owner, 2026-11-11).
const heroPhone = { src: '/landing/hero-phone.webp', alt: 'My Story in the All My Days iPhone app', width: 780, height: 1688 } as const
const heroPreview = STORY_SCREENSHOT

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

// "Everything" band closing One home (owner, 2026-11-11): one story spine across the page with one thing of each kind
// on it, so the page says once that a single app holds all of it. Photos are licensed demo
// images (design/landing/photos/manifest.json); the rest is fictional.
const everything = [
  { kind: 'journal', label: 'Journal', toneClass: 'tone-blue' },
  { kind: 'habit', label: 'Habits', toneClass: 'tone-teal' },
  { kind: 'milestone', label: 'Milestones', toneClass: 'tone-amber' },
  { kind: 'photos', label: 'Photos', toneClass: 'tone-rose' },
  { kind: 'video', label: 'Videos', toneClass: 'tone-blue' }
] as const
const habitWeek = [true, true, true, true, true, true, true] // the last week of a 21-day streak: all ticked

// "One home" section: the same four moments twice. Left, scattered across other apps, each drawn in that app's
// own look; right, kept on a story timeline drawn like My Story. Each fragment shares a photo or a name with
// exactly one card. Photos are licensed demo images (design/landing/photos/manifest.json); the rest is fictional.
const rollPhotos = ['coast-move', 'sunday-market', 'lisbon', 'sourdough', 'autumn-walk', 'kyoto']
  .map(slot => `/landing/fragments/roll-${slot}.webp`)
// Optional public assets are runtime URLs so the text-first build can omit the files.
const coastPhoto = '/landing/fragments/coast-move.webp'
const beachPhoto = '/landing/fragments/pepper-beach.webp'
// Chronological, in the DOM too; CSS alternates memories either side of the spine, as in the app's desktop My Story:
// the spine in the phase's colour, each memory in its own colour with its dot on the spine (owner, 2026-11-11).
type StoryMemory = { title: string, date: string, toneClass: string, photo?: string, note?: string, achievement?: boolean }
const storyPhases: { title: string, dates: string, toneClass: string, memories: StoryMemory[] }[] = [
  {
    title: 'By the sea',
    dates: 'Mar 2020 – Apr 2022',
    toneClass: 'tone-teal',
    memories: [
      { title: 'Moving to the coast', date: 'Aug 2020', toneClass: 'tone-teal', photo: coastPhoto },
      { title: 'A week in Lisbon', date: 'Apr 2021', toneClass: 'tone-amber', photo: '/landing/fragments/lisbon.webp' }
    ]
  },
  {
    title: 'Home with Sam',
    dates: 'May 2022 – now',
    toneClass: 'tone-rose',
    memories: [
      { title: 'Pepper\'s first beach', date: 'Jun 2024', toneClass: 'tone-blue', photo: beachPhoto },
      { title: 'First marathon', date: 'Oct 2025', toneClass: 'tone-amber', note: 'Sam at the finish line, 4:12:36.', achievement: true }
    ]
  }
]

// The demo moments (docs/landing-strategy.md): start, keep today, rediscover, each shown by real captures of
// the demo account (design/video/capture/landing-media.sh): Begin and Keep as short phone clips, Rediscover as two
// resurfaced cards themselves (a journal memory in front of a habit milestone).
type Still = { src: string, alt: string, width: number, height: number }
type MomentMedia =
  | { kind: 'clip', src: string, poster: string, label: string }
  | { kind: 'cards', front: Still, back: Still }
// No Habits scene (owner + Astra, 2026-11-11): habits show as breadth (the hero subhead, the Everything band) and as
// resurfaced milestones (the Rediscover habit card), not as a fourth demonstration.
const moments: { id: string, title: string, accent: string, desc: string, media: MomentMedia }[] = [
  {
    id: 'start',
    title: 'Start with',
    accent: 'a few memories.',
    desc: 'Speak or type a few moments, review them, and your first memories are in place.',
    media: {
      kind: 'clip',
      src: '/api/landing/video/begin.mp4',
      poster: '/landing/begin-poster.webp',
      label: 'Life Setup on iPhone: eight drafted memories are reviewed and added, and My Story opens with "Your story has begun"'
    }
  },
  {
    id: 'today',
    title: 'Keep',
    accent: 'today.',
    // Never "save it to your story": that is T0050, post-v1 (docs/landing-strategy.md, Days into the story).
    desc: 'A line, a photo, how the day felt. Keep the little details of an ordinary day.',
    media: {
      kind: 'clip',
      src: '/api/landing/video/keep.mp4',
      poster: '/landing/keep-poster.webp',
      label: 'The journal on iPhone: a month of days with moods and tags, then 31 October opened with its summary, photo and entry'
    }
  },
  {
    id: 'rediscover',
    title: 'Rediscover',
    accent: 'what mattered.',
    desc: 'Rediscover favourite memories, chapters of your life, and milestones from the habits you keep.',
    media: {
      kind: 'cards',
      front: {
        src: '/landing/rediscover-card.webp',
        alt: '"From your journey" on the Home screen: a photo of three friends on a beach, "Florida, day one: beach, fries and zero plans", from 5 November 2025, 1 year ago',
        width: 880,
        height: 1012
      },
      back: {
        src: '/landing/habit-milestone-card.webp',
        alt: '"From your journey": a habit achievement, 2,000 minutes logged in the Jogging habit',
        width: 1080,
        height: 844
      }
    }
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
    a: appsLive
      ? 'On the web, iPhone and Android, with one archive that stays in sync across all of them.'
      : 'On the web now. iPhone and Android apps are coming soon, with one archive that stays in sync across all of them.'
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

// "Watch intro" in the hero: bring the film into view and play it from the beginning (a user gesture, so it plays with sound).
const film = ref<{ start: (fromStart?: boolean) => Promise<void>, $el: HTMLElement } | null>(null)
const watchFilm = () => {
  film.value?.$el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  void film.value?.start(true)
}

// The film plays alone: when it starts it pauses the muted demonstrations, and a demonstration the visitor starts
// pauses the film. Muted demonstrations may play together.
const pauseOtherVideos = (event: Event) => {
  const started = event.target
  if (!(started instanceof HTMLVideoElement)) return
  pageEl.value?.querySelectorAll('video').forEach((video) => {
    if (video !== started && !video.paused && (!started.muted || !video.muted)) video.pause()
  })
}

onMounted(() => {
  routeNativeLaunch()
  setupRevealObserver()
  pageEl.value?.addEventListener('play', pauseOtherVideos, true)
})

onBeforeUnmount(() => {
  revealObserver?.disconnect()
  pageEl.value?.removeEventListener('play', pauseOtherVideos, true)
})
</script>

<template>
  <div ref="pageEl" class="landing-page" :class="{ 'reveal-ready': revealReady }">
    <main>
      <!-- Poster: promise first, then the product itself. -->
      <section class="hero tone-a">
        <div class="days" aria-hidden="true">
          <i v-for="day in heroDays" :key="day.key" :class="day.toneClass" :style="day.style" />
        </div>
        <div class="hero-copy">
          <h1 class="hero-title reveal"><span>4,000 weeks in a life.</span> <span class="accent">Keep your best moments.</span></h1>
          <p class="hero-sub reveal d1">
            <span v-for="line in heroDescription" :key="line">{{ `${line} ` }}</span>
          </p>
          <div class="hero-actions reveal d2">
            <div class="hero-cta-row">
              <NuxtLink :to="signupLink('landing', 'hero')" class="btn-solid">Start your free trial</NuxtLink>
              <button v-if="LANDING_MEDIA_AVAILABLE" type="button" class="btn-outline" @click="watchFilm">
                <UIcon name="i-solar-play-bold" aria-hidden="true" />
                <span>Watch intro</span>
              </button>
            </div>
            <p class="fine">{{ trialNote }}</p>
            <p v-if="appsLive" class="fine hero-platforms">
              <span>Also on</span>
              <a :href="STORE_LINKS.ios!" class="hero-store"><UIcon name="i-simple-icons-apple" aria-hidden="true" />iPhone</a>
              <span>and</span>
              <a :href="STORE_LINKS.android!" class="hero-store"><UIcon name="i-simple-icons-android" aria-hidden="true" />Android</a>
            </p>
            <p v-else class="fine hero-platforms">
              <UIcon name="i-simple-icons-apple" aria-hidden="true" />
              <span>iPhone and</span>
              <UIcon name="i-simple-icons-android" aria-hidden="true" />
              <span>Android coming soon</span>
            </p>
          </div>
        </div>
        <figure v-if="LANDING_MEDIA_AVAILABLE" class="hero-visual reveal d2">
          <LandingLaptop class="hero-laptop">
            <!-- Hidden at phone widths, where a blank source keeps the desktop capture from loading. -->
            <picture>
              <source media="(max-width: 520px)" srcset="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">
              <img :src="heroPreview.src" :alt="heroPreview.alt" :width="heroPreview.width" :height="heroPreview.height" fetchpriority="high">
            </picture>
          </LandingLaptop>
          <LandingPhone class="hero-phone">
            <img :src="heroPhone.src" :alt="heroPhone.alt" :width="heroPhone.width" :height="heroPhone.height" decoding="async">
          </LandingPhone>
        </figure>
      </section>

      <section v-if="LANDING_MEDIA_AVAILABLE" id="intro" class="chapter-section tone-b">
        <!-- The film alone: no title or subtext (owner, 2026-11-11). -->
        <div class="wrap">
          <LandingFilm ref="film" class="reveal" />
        </div>
      </section>

      <section id="home" class="chapter-section tone-a">
        <div class="wrap">
          <h2 class="title reveal d1">Your data is everywhere.<br><span class="accent">Give them one home.</span></h2>
          <p class="lede lede-home reveal d1">
            <span>Photos in one app, habits in another, milestones nowhere at all.</span>
            <span>All My Days keeps them as one coherent story.</span>
          </p>

          <div class="gather reveal d2">
            <div class="gather-side">
              <p class="gather-label">
                <UIcon name="i-solar-widget-4-line-duotone" class="gather-icon" aria-hidden="true" />Scattered across apps
              </p>
              <div v-if="LANDING_MEDIA_AVAILABLE" class="scatter" aria-hidden="true">
                <!-- Photos: the most of everything, the least sorted; behind the rest, a little out of focus. -->
                <div class="frag frag-roll">
                  <div class="roll-grid">
                    <img v-for="src in rollPhotos" :key="src" :src="src" alt="" width="96" height="96" loading="lazy">
                  </div>
                  <p class="roll-meta">Recents · 12,408</p>
                </div>
                <div class="frag frag-chat">
                  <img :src="coastPhoto" alt="" width="200" height="120" loading="lazy">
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
                  <img :src="beachPhoto" alt="" width="40" height="40" loading="lazy">
                </div>
                <div class="frag frag-run">
                  <p class="run-kind">Outdoor run</p>
                  <p class="run-distance">42.2<small>km</small></p>
                  <svg class="run-route" viewBox="0 0 120 36"><path d="M3 28 C 18 6, 32 34, 50 18 S 82 4, 94 20 S 112 32, 117 10" /></svg>
                  <p class="run-meta">4:12:36 · 19 Oct 2025</p>
                </div>
              </div>
            </div>

            <!-- Lucide's arrow-big-right, drawn inline so it can be filled (owner, 2026-11-11). -->
            <svg class="gather-arrow" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M11 9a1 1 0 0 0 1-1V5.061a1 1 0 0 1 1.811-.75l6.836 6.836a1.207 1.207 0 0 1 0 1.707l-6.836 6.835a1 1 0 0 1-1.811-.75V16a1 1 0 0 0-1-1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z" />
            </svg>

            <div class="gather-side">
              <p class="gather-label">
                <Logo class="gather-logo" />Kept as one story
              </p>
              <ol class="story" aria-label="Example: the same moments on a story timeline">
                <li v-for="phase in storyPhases" :key="phase.title" class="story-phase" :class="phase.toneClass">
                  <div class="phase-card">
                    <p class="phase-title">{{ phase.title }}</p>
                    <p class="phase-dates">{{ phase.dates }}</p>
                  </div>
                  <i class="story-spine" aria-hidden="true" />
                  <ol class="story-memories">
                    <li
                      v-for="(memory, index) in phase.memories"
                      :key="memory.title"
                      class="memory-card"
                      :class="[memory.toneClass, index % 2 ? 'story-right' : 'story-left']"
                      :style="{ gridRow: `${index + 1} / span ${index === phase.memories.length - 1 ? 1 : 2}` }"
                    >
                      <!-- The app's photo band: the photo whole, over a blurred, dimmed copy of itself. -->
                      <div v-if="LANDING_MEDIA_AVAILABLE && memory.photo" class="memory-photo">
                        <img :src="memory.photo" alt="" class="memory-photo-fill" width="240" height="96" loading="lazy">
                        <img :src="memory.photo" alt="" width="240" height="96" loading="lazy">
                      </div>
                      <div class="memory-body">
                        <p class="memory-head">
                          <span class="memory-name">
                            <UIcon v-if="memory.achievement" name="i-noto-sports-medal" class="memory-medal" aria-hidden="true" />
                            {{ memory.title }}
                          </span>
                          <span class="memory-date">{{ memory.date }}</span>
                        </p>
                        <p v-if="memory.note" class="memory-note">{{ memory.note }}</p>
                      </div>
                    </li>
                  </ol>
                </li>
              </ol>
            </div>
          </div>

        </div>
      </section>

      <!-- Everything (owner, 2026-11-11): its own section after One home; one spine with one item of each kind. -->
      <section class="chapter-section everything tone-b">
        <div class="wrap">
          <h2 class="title reveal"><Logo class="title-logo" />All My Days. <span class="accent">One app, for everything that matters.</span></h2>
          <ol class="ev-track reveal">
            <li v-for="(item, index) in everything" :key="item.kind" class="ev-item" :class="[item.toneClass, `ev-is-${item.kind}`]" :style="{ '--col': index + 1, '--label-row': 2 * index + 1, '--card-row': 2 * index + 2 }">
              <div v-if="LANDING_MEDIA_AVAILABLE || (item.kind !== 'photos' && item.kind !== 'video')" class="ev-card" aria-hidden="true">
                <template v-if="item.kind === 'journal'">
                  <p class="ev-meta"><UIcon name="i-noto-smiling-face-with-smiling-eyes" class="ev-emoji" />Tue 14 Oct</p>
                  <p class="ev-text">Long walk by the harbour, then soup at Mum's.</p>
                </template>
                <template v-else-if="item.kind === 'habit'">
                  <p class="ev-meta ev-meta-split"><span>Morning run</span><span><UIcon name="i-noto-fire" class="ev-emoji" />21</span></p>
                  <span class="ev-week">
                    <i v-for="(done, day) in habitWeek" :key="day" :class="{ done }"><UIcon v-if="done" name="i-lucide-check" /></i>
                  </span>
                  <p class="ev-sub">21-day streak</p>
                </template>
                <template v-else-if="item.kind === 'milestone'">
                  <UIcon name="i-noto-sports-medal" class="ev-medal" />
                  <p class="ev-title">First marathon</p>
                  <p class="ev-date">Oct 2025</p>
                </template>
                <template v-else-if="item.kind === 'photos'">
                  <span class="ev-photos">
                    <img v-for="photo in ['autumn-walk', 'lisbon', 'kyoto']" :key="photo" :src="`/landing/fragments/roll-${photo}.webp`" alt="" width="96" height="96" loading="lazy">
                  </span>
                  <p class="ev-sub">Lisbon · 24 photos</p>
                </template>
                <template v-else>
                  <span class="ev-media">
                    <img :src="beachPhoto" alt="" width="180" height="120" loading="lazy">
                    <i class="ev-play"><UIcon name="i-solar-play-bold" /></i>
                    <b class="ev-badge">0:14</b>
                  </span>
                </template>
              </div>
              <i class="ev-dot" aria-hidden="true" />
              <p class="ev-label">{{ item.label }}</p>
            </li>
          </ol>
        </div>
      </section>

      <section class="chapter-section tone-a">
        <div class="wrap">
          <article v-for="(moment, index) in moments" :id="moment.id" :key="moment.id" class="scene" :class="{ flip: index % 2 === 1 }">
            <div class="scene-copy reveal">
              <h2 class="title title-left">{{ moment.title }} <span class="accent">{{ moment.accent }}</span></h2>
              <p class="lede lede-left">{{ moment.desc }}</p>
            </div>
            <div v-if="LANDING_MEDIA_AVAILABLE" class="scene-media reveal d1">
              <LandingPhoneClip
                v-if="moment.media.kind === 'clip'"
                :src="moment.media.src"
                :poster="moment.media.poster"
                :label="moment.media.label"
              />
              <figure v-else class="still-cards">
                <img
                  v-for="card in [moment.media.front, moment.media.back]"
                  :key="card.src"
                  :src="card.src"
                  :alt="card.alt"
                  :width="card.width"
                  :height="card.height"
                  :class="card === moment.media.front ? 'card-front' : 'card-back'"
                  loading="lazy"
                  decoding="async"
                >
              </figure>
            </div>
          </article>
        </div>
      </section>

      <section id="privacy" class="chapter-section tone-b">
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

      <section id="faq" class="chapter-section tone-a">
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

      <section class="closing tone-b">
        <h2 class="closing-title reveal">Begin your <span class="accent">timeline.</span></h2>
        <p class="fine reveal d1">{{ trialNote }}</p>
        <div class="closing-actions reveal d2">
          <NuxtLink :to="signupLink('landing', 'closing')" class="btn-solid">Start your free trial</NuxtLink>
          <NuxtLink to="/pricing" class="btn-quiet">See pricing</NuxtLink>
        </div>
      </section>
    </main>

  </div>
</template>

<style scoped>
/* Invariants: the public-site rules in main.css (.marketing) apply; the section II fragments alone borrow other
   apps' system and serif faces, on purpose. */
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
  width: min(100%, 860px);
  container-type: inline-size;
}

/* Each sentence holds one line (owner, 2026-11-01): the type scales with the copy column so the longer sentence
   (about 10.45em) fits, up to the 79px desktop size. */
.hero-title {
  font-family: var(--lp-display);
  font-size: min(79px, 100cqi / 10.7);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 1.02;
}

.hero-title span {
  display: block;
  white-space: nowrap;
}

.hero-sub {
  margin: 34px auto 0;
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
  margin-top: 88px;
}

/* Phones keep the first rhythm increase (owner, 2026-11-11); the desktop block below sets its own. */
.hero-visual {
  width: min(100%, 1040px);
  margin: clamp(70px, 10vw, 120px) 0 0;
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


.hero-store {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--lp-primary-b);
}

.hero-store:hover {
  color: var(--lp-t1);
}

.hero-cta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-bottom: 10px; /* a little more air above the trial note than between the notes */
}

/* Desktop My Story in a 16:9 laptop and the native My Story in a phone beside it, side by side with no overlap and
   centred on one line (owner, 2026-11-11): the phone about 97% of the laptop's height (laptop height = 0.5987 x its
   width, phone height = 2.2308 x its screen width), 7% apart. */
.hero-visual {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7%;
}

.hero-laptop {
  flex: none;
  width: 72%;
}

.hero-phone {
  --phone-screen: calc(min(100vw - 2 * var(--lp-gutter), 1100px) * 0.1874);
  flex: none;
}

@media (min-width: 901px) {
  /* Airy and symmetric (owner, 2026-11-11): equal air above the headline (below the 74px nav) and below the
     subhead, and the product starting low enough that a 1440x900 window shows only its top edge (from about 750px). */
  .hero {
    padding-top: calc(74px + 96px);
  }

  .hero-title {
    font-size: min(74px, 100cqi / 10.7);
  }

  .hero-sub {
    margin-top: 40px;
    color: color-mix(in srgb, var(--lp-t1) 80%, var(--lp-bg));
    font-size: 22px;
    line-height: 1.55;
  }

  .hero-actions {
    margin-top: 96px;
  }

  .hero-visual {
    width: min(100%, 1100px);
    margin-top: 96px;
  }
}

.hero-phone img {
  object-fit: cover;
}

.hero-platforms {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: -8px;
  font-size: 13px;
}

.lede-home {
  max-width: 70ch;
}

.lede-home span {
  display: block;
}

/* Scene media: phone clips (LandingPhoneClip) and the resurfaced card, centred in their half. */
.scene-media {
  display: flex;
  justify-content: center;
}

/* Rediscover: two "From your journey" cards as the app draws them, at an angle to each other with a small overlap
   (owner, 2026-11-11): the habit milestone behind at the upper right, the journal memory in front at the lower left,
   offset only a little in height so they overlap at one edge, lifted on a warm glow like the hero's. Sizes and
   offsets are fractions of the pair's width. */
.still-cards {
  position: relative;
  display: grid;
  flex-shrink: 0; /* .scene-media is a flex row: without this the pair shrinks back to its column */
  width: min(115%, 620px); /* about 15% past its column into the gap, larger than a phone beside copy (owner) */
  margin: 0;
}

.still-cards img {
  grid-area: 1 / 1;
  display: block;
  height: auto;
}

.card-front {
  z-index: 1;
  width: 55%;
  margin-top: 22%;
  border-radius: 3.6% / 3.1%;
  box-shadow: 0 40px 100px rgba(0, 0, 0, 0.6), 0 0 0 1px var(--lp-line-2);
  transform: rotate(-4deg);
}

/* Rounded to the capture's own corners (48 of 2356 x 1842 px) so an ordinary shadow follows its outline; a filter
   shadow on a turned image renders it soft. */
.card-back {
  justify-self: end;
  width: 64%;
  margin-top: 2%;
  border-radius: 2.04% / 2.6%;
  box-shadow: 0 30px 70px rgba(0, 0, 0, 0.55), 0 0 0 1px var(--lp-line-2);
  transform: rotate(5deg);
}

.still-cards::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 8% -6% 16%;
  background: radial-gradient(closest-side, rgba(59, 130, 246, 0.22), transparent), radial-gradient(45% 50% at 70% 70%, rgba(230, 162, 60, 0.1), transparent);
  filter: blur(40px);
  pointer-events: none;
}

/* Everything, after One home: the title, then one spine across the full width with one item of each kind standing on
   it (quiet cards, each on a stem to its dot in the item's colour), labels beneath; on phones the spine runs down
   the middle and the items alternate either side. */
.title-logo {
  display: inline-block;
  width: auto;
  height: 0.82em;
  margin-right: 0.22em;
  vertical-align: -0.06em;
}

/* Desktop: three rows (above the spine, the spine, below it); the items alternate, card above and label below, then
   the reverse (owner, 2026-11-11). Each item's parts are placed in its column (--col). */
.ev-track {
  --dot: 14px;
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  grid-template-rows: auto var(--dot) auto;
  column-gap: clamp(12px, 2vw, 28px);
  margin: clamp(56px, 8vw, 88px) 0 0;
  padding: 0;
  list-style: none;
}

/* The spine, bled to the page edges and fading out there, in the items' colours from left to right. */
.ev-track::before {
  content: '';
  grid-row: 2;
  grid-column: 1 / -1;
  align-self: center;
  height: 4px;
  margin: 0 calc(50% - 50vw);
  background: linear-gradient(90deg, transparent, var(--lp-primary) 14%, var(--lp-teal) 32%, var(--lp-amber) 50%, var(--lp-rose) 68%, var(--lp-primary) 86%, transparent);
  opacity: 0.85;
}

.ev-item {
  display: contents;
}

.ev-card,
.ev-dot,
.ev-label {
  grid-column: var(--col);
  justify-self: center;
}

.ev-card {
  position: relative;
  grid-row: 1;
  align-self: end;
  width: min(100%, 200px);
  margin-bottom: 22px; /* the stem */
  padding: 12px 14px;
  border: 1px solid var(--lp-line-2);
  border-radius: 10px;
  background: #1a1a1f;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
  color: var(--lp-t1);
  text-align: left;
}

.ev-card::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  width: 2px;
  height: 22px;
  background: color-mix(in srgb, var(--tone) 70%, transparent);
  transform: translateX(-50%);
}

.ev-dot {
  position: relative;
  z-index: 1;
  grid-row: 2;
  width: var(--dot);
  height: var(--dot);
  border: 3px solid var(--lp-bg-2); /* the section's ground */
  border-radius: 50%;
  background: var(--tone);
}

.ev-label {
  grid-row: 3;
  align-self: start;
  padding-top: 12px;
  color: color-mix(in srgb, var(--tone) 55%, white);
  font-family: var(--lp-display);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  line-height: 1.3;
  text-transform: uppercase;
}

.ev-item:nth-child(even) .ev-card {
  grid-row: 3;
  align-self: start;
  margin: 22px 0 0;
}

.ev-item:nth-child(even) .ev-card::after {
  top: auto;
  bottom: 100%;
}

.ev-item:nth-child(even) .ev-label {
  grid-row: 1;
  align-self: end;
  padding: 0 0 12px;
}

.ev-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.ev-meta-split {
  justify-content: space-between;
  color: var(--lp-t1);
  font-size: 13px;
  letter-spacing: 0;
  text-transform: none;
}

.ev-meta-split span {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.ev-emoji {
  width: 15px;
  height: 15px;
}

.ev-text {
  margin-top: 6px;
  font-size: 13.5px;
  line-height: 1.4;
}

.ev-sub {
  margin-top: 6px;
  color: var(--lp-t2);
  font-size: 12.5px;
  line-height: 1.3;
}

.ev-week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  margin-top: 10px;
}

/* A week of check-ins: ticked boxes in the habit's colour, the missed day an empty box. */
.ev-week i {
  display: grid;
  min-width: 0;
  aspect-ratio: 1;
  place-items: center;
  border: 1.5px solid rgba(255, 255, 255, 0.22);
  border-radius: 5px;
}

.ev-week i.done {
  border-color: var(--tone);
  background: var(--tone);
  color: #0b0b0d;
}

/* The tick scales with its box, so seven boxes fit the narrowest card. */
.ev-week i > * {
  width: 70%;
  height: 70%;
}

.ev-is-milestone .ev-card {
  text-align: center;
}

.ev-medal {
  width: 30px;
  height: 30px;
}

.ev-title {
  margin-top: 4px;
  font-family: var(--lp-display);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
}

.ev-date {
  margin-top: 3px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.ev-is-video .ev-card {
  padding: 5px;
}

/* Photos: three framed prints across the card's width, a little overlapped and turned. */
.ev-photos {
  display: flex;
  justify-content: center;
  padding: 4px 0 2px;
}

.ev-photos img {
  width: 37%;
  height: auto;
  aspect-ratio: 1;
  border: 2px solid rgba(255, 255, 255, 0.9);
  border-radius: 5px;
  object-fit: cover;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.4);
}

.ev-photos img + img {
  margin-left: -7%;
}

.ev-photos img:nth-child(1) { transform: rotate(-6deg); }
.ev-photos img:nth-child(2) { z-index: 1; transform: translateY(-3px) rotate(2deg); }
.ev-photos img:nth-child(3) { transform: rotate(7deg); }

/* Video: the picture across the card's full width, its length in the corner. */
.ev-media {
  position: relative;
  display: grid;
  place-items: center;
}

.ev-media img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 3 / 2;
  border-radius: 6px;
  object-fit: cover;
}

.ev-play {
  position: absolute;
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 16px;
  backdrop-filter: blur(4px);
}

.ev-play > * {
  margin-left: 2px;
}

.ev-badge {
  position: absolute;
  right: 6px;
  bottom: 6px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.6);
  font-size: 10.5px;
  font-weight: 600;
}

/* One home: fragments on the left, the same life kept in order on the right. */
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

/* The turn from scattered to kept: one filled primary arrow between the halves, pointing down once they stack. */
.gather-arrow {
  align-self: center;
  width: 40px;
  height: 40px;
  fill: var(--lp-primary);
  stroke: var(--lp-primary);
  stroke-linejoin: round;
  stroke-width: 2;
  filter: drop-shadow(0 6px 18px rgba(59, 130, 246, 0.35));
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
  width: 4px;
  background: color-mix(in srgb, var(--tone) 85%, transparent);
}

.story-phase:first-child .story-spine {
  border-radius: 4px 4px 0 0;
}

.story-phase:last-child .story-spine {
  border-radius: 0 0 4px 4px;
}

/* A phase as the app's phase card, tinted by its colour. */
.phase-card {
  z-index: 1;
  grid-column: 1 / -1;
  grid-row: 1;
  justify-self: center;
  margin: 0 0 16px;
  padding: 9px 22px 10px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--tone) 30%, #1b1b1f);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
  text-align: center;
}

.story-phase + .story-phase .phase-card {
  margin-top: 4px;
}

.phase-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 15.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.phase-dates {
  margin-top: 2px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11.5px;
  letter-spacing: 0.03em;
  line-height: 1.3;
  white-space: nowrap;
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

/* A memory as the app draws it: a solid card in the memory's own colour. */
.memory-card {
  position: relative;
  border-radius: 10px;
  background: color-mix(in srgb, var(--tone) 48%, #141418);
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
}

/* Its dot on the spine, in its colour. */
.memory-card::after {
  content: '';
  position: absolute;
  top: 16px;
  width: 14px;
  height: 14px;
  border: 3px solid var(--lp-bg);
  border-radius: 50%;
  background: var(--tone);
}

.memory-card.story-left::after { right: -21px; }
.memory-card.story-right::after { left: -21px; }

.memory-photo {
  display: grid;
  height: 92px;
  overflow: hidden;
  place-items: center;
  border-radius: 10px 10px 0 0;
  background: #0e0e10;
}

.memory-photo img {
  position: relative;
  z-index: 1;
  grid-area: 1 / 1;
  display: block;
  width: auto;
  max-width: calc(100% - 24px);
  height: calc(100% - 14px);
  border-radius: 6px;
  object-fit: cover;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.4);
}

.memory-photo img.memory-photo-fill {
  width: 100%;
  max-width: none;
  height: 100%;
  z-index: 0;
  border-radius: 0;
  box-shadow: none;
  filter: blur(12px) brightness(0.45);
  transform: scale(1.25);
}

.memory-body {
  padding: 9px 12px 11px;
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
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.25;
}

.memory-date {
  color: rgba(255, 255, 255, 0.85);
  font-family: var(--lp-display);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
}

.memory-note {
  margin-top: 7px;
  padding-top: 7px;
  border-top: 1px solid rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.8);
  font-size: 13px;
  line-height: 1.45;
}

.memory-medal {
  width: 1em;
  height: 1em;
  margin-right: 3px;
  vertical-align: -0.12em;
}

/* Scenes (Begin, Keep, Rediscover): copy and product side by side, alternating. */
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

  /* Stacked, the pair has no gap to grow into: the cards take more of its width instead. */
  .still-cards {
    width: min(100%, 560px);
  }

  .card-front {
    width: 61%;
  }

  .card-back {
    width: 70%;
  }
}

@media (max-width: 720px) {
  /* Phones: one side for readability (owner, 2026-11-11): the spine down the left, each item's dot and label on it
     with its card beneath; twice the usual edge inset. */
  .chapter-section.everything {
    padding-right: calc(2 * var(--lp-gutter));
    padding-left: calc(2 * var(--lp-gutter));
  }

  .ev-track {
    grid-template-columns: 28px minmax(0, 1fr);
    grid-template-rows: none;
    align-items: center;
    row-gap: 0;
    column-gap: 12px;
  }

  .ev-track::before {
    position: absolute;
    grid-area: auto;
    align-self: stretch;
    top: 0;
    bottom: 0;
    left: 12px;
    width: 4px;
    height: auto;
    margin: 0;
    background: linear-gradient(180deg, transparent, var(--lp-primary) 10%, var(--lp-teal) 30%, var(--lp-amber) 50%, var(--lp-rose) 70%, var(--lp-primary) 90%, transparent);
  }

  .ev-dot,
  .ev-label,
  .ev-item:nth-child(even) .ev-label {
    grid-row: var(--label-row);
    align-self: center;
  }

  .ev-dot {
    grid-column: 1;
    justify-self: center;
  }

  .ev-label,
  .ev-item:nth-child(even) .ev-label {
    grid-column: 2;
    justify-self: start;
    padding: 0;
    text-align: left;
  }

  .ev-card,
  .ev-item:nth-child(even) .ev-card {
    grid-row: var(--card-row);
    grid-column: 2;
    align-self: start;
    justify-self: stretch;
    width: auto;
    max-width: 340px;
    margin: 10px 0 28px;
  }

  .ev-item:last-child .ev-card {
    margin-bottom: 0;
  }

  .ev-card::after,
  .ev-item:nth-child(even) .ev-card::after {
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
  /* Phones see the phone alone, its upper part rising from the hero's lower edge (the header and the first two
     memories), so the hero stays short (owner, 2026-11-11). Only the bottom is clipped, keeping the side shadows. */
  .hero {
    padding-bottom: 0;
  }

  .hero-laptop {
    display: none;
  }

  .hero-visual {
    --phone-screen: min(300px, 100vw - 2 * var(--lp-gutter) - 48px);
    height: calc(var(--phone-screen) * 1.5);
    align-items: flex-start;
    clip-path: inset(-120px -120px 0 -120px);
  }

  .hero-phone {
    --phone-screen: inherit;
  }

  /* The subtext's two set lines would each wrap here, so it flows as one balanced paragraph instead. */
  .hero-sub {
    text-wrap: balance;
  }

  .hero-sub span {
    display: inline;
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
