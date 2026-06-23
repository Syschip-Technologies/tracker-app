<script setup lang="ts">
definePageMeta({ layout: false, ssr: true })

useHead({
  title: 'All My Days - Your private life archive',
  meta: [
    {
      name: 'description',
      content: 'Capture one meaningful thing in under 20 seconds. All My Days turns scattered moments, habits, and memories into a private life archive that gets better over time.'
    },
    { property: 'og:title', content: 'All My Days - Your private life archive' },
    {
      property: 'og:description',
      content: 'For people who believe their days are worth remembering. Start a private archive for your journal, habits, memories, and life timeline.'
    },
    { property: 'og:type', content: 'website' }
  ]
})

const isScrolled = ref(false)
const pageEl = ref<HTMLElement | null>(null)
let revealObserver: IntersectionObserver | null = null

const scatteredInputs = [
  { icon: 'i-lucide-camera', label: 'Camera roll', detail: 'Photos without context' },
  { icon: 'i-lucide-notebook-pen', label: 'Notes app', detail: 'Thoughts you never revisit' },
  { icon: 'i-lucide-circle-check', label: 'Habit tracker', detail: 'Progress without a story' },
  { icon: 'i-lucide-calendar-days', label: 'Calendar', detail: 'Dates without meaning' }
]

const proofFrames = [
  {
    eyebrow: 'Today capture',
    title: 'One minute at the end of the day',
    body: 'Mood, habits, one line, and a photo when it matters.',
    icon: 'i-lucide-pen-line',
    lines: ['Felt calm after the walk', 'Read 20 pages', 'Called Maya']
  },
  {
    eyebrow: 'Resurfacing',
    title: 'Your past comes back with context',
    body: 'Journal notes, habit milestones, memories, and My Story moments can reappear when they matter.',
    icon: 'i-lucide-history',
    lines: ['From this week last year', 'First 30-day streak', 'A photo you saved']
  },
  {
    eyebrow: 'Life timeline',
    title: 'A private record you can actually see',
    body: 'Days become months. Months become eras. The archive compounds.',
    icon: 'i-lucide-route',
    lines: ['2024: moved cities', '2025: built consistency', '2026: still becoming']
  }
]

const steps = [
  {
    title: 'Capture one thing',
    body: 'Open the app, record the smallest honest signal from today, and leave.'
  },
  {
    title: 'Build the archive',
    body: 'Your journal, habits, mood, media, and milestones collect into one private record.'
  },
  {
    title: 'Revisit the story',
    body: 'See the patterns, chapters, and resurfaced memories that scattered tools never show you.'
  }
]

const privacyItems = [
  {
    icon: 'i-lucide-lock-keyhole',
    title: 'Private by default',
    body: 'Your journal, habits, memories, and life timeline are visible only to you.'
  },
  {
    icon: 'i-lucide-download',
    title: 'Your data is yours',
    body: 'Export your archive, delete your account, and leave without being trapped.'
  },
  {
    icon: 'i-lucide-badge-x',
    title: 'No ads or selling',
    body: 'Your personal entries and photos are not sold, targeted, or used to train models.'
  },
  {
    icon: 'i-lucide-shield-check',
    title: 'Protected media',
    body: 'Photos and videos stay private. Shared access links are temporary, not public.'
  },
  {
    icon: 'i-lucide-sparkles',
    title: 'Optional AI',
    body: 'AI insights are opt-in and only process what the feature needs.'
  }
]

const onScroll = () => {
  isScrolled.value = window.scrollY > 16
}

onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })

  if ('IntersectionObserver' in window) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('is-visible')
          revealObserver?.unobserve(entry.target)
        })
      },
      { threshold: 0.12, rootMargin: '0px 0px -48px 0px' }
    )
    pageEl.value?.querySelectorAll('.lp-reveal').forEach((node) => revealObserver?.observe(node))
  } else {
    pageEl.value?.querySelectorAll('.lp-reveal').forEach((node) => node.classList.add('is-visible'))
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  revealObserver?.disconnect()
})
</script>

<template>
  <div ref="pageEl" class="lp-page">
    <nav class="lp-nav" :class="{ 'is-scrolled': isScrolled }" aria-label="Primary navigation">
      <NuxtLink to="/" class="lp-brand" aria-label="All My Days home">
        <img src="/icon-192.png" alt="" width="40" height="40" aria-hidden="true">
        <span>All My Days</span>
      </NuxtLink>

      <div class="lp-nav-links">
        <NuxtLink to="#proof">Product</NuxtLink>
        <NuxtLink to="#how-it-works">How it works</NuxtLink>
        <NuxtLink to="#privacy">Privacy</NuxtLink>
        <NuxtLink to="/pricing">Pricing</NuxtLink>
      </div>

      <div class="lp-nav-actions">
        <NuxtLink to="/login" class="lp-nav-login">Sign in</NuxtLink>
        <NuxtLink to="/login?tab=signup" class="lp-nav-cta">
          <span>Start Free</span>
          <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
    </nav>

    <main>
      <section class="lp-hero" aria-labelledby="hero-title">
        <div class="lp-hero-noise" aria-hidden="true" />
        <div class="lp-hero-grid">
          <div class="lp-hero-copy lp-reveal is-visible">
            <p class="lp-kicker">Private life archive</p>
            <h1 id="hero-title">
              You're already living a remarkable story.
              <span>You just can't see it yet.</span>
            </h1>
            <p class="lp-hero-body">
              Log your mood, tick a habit, write one line, or save a photo in under 20 seconds.
              Watch your days become a private archive you can actually revisit.
            </p>
            <p class="lp-tribe">For people who believe their days are worth remembering.</p>

            <div class="lp-hero-actions" aria-label="Get started">
              <NuxtLink to="/login?tab=signup" class="lp-btn lp-btn-primary">
                <span>Start Free</span>
                <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
              </NuxtLink>
              <NuxtLink to="/pricing" class="lp-btn lp-btn-secondary">See pricing</NuxtLink>
            </div>

            <div class="lp-proof-strip" aria-label="Product promises">
              <span>No credit card to start</span>
              <span>Private by default</span>
              <span>Free to begin</span>
            </div>
          </div>

          <div class="lp-hero-product lp-reveal is-visible">
            <div class="lp-phone-shell">
              <div class="lp-phone-top">
                <span />
                <strong>Today</strong>
                <small>8:42 PM</small>
              </div>
              <div class="lp-day-card">
                <p class="lp-mini-label">Journal screenshot placeholder</p>
                <h2>June 23</h2>
                <p>Felt clear after a long walk. Kept the reading habit alive.</p>
                <div class="lp-mood-row">
                  <span class="lp-mood-good">Calm</span>
                  <span>Read</span>
                  <span>Walk</span>
                </div>
              </div>
              <div class="lp-memory-card">
                <UIcon name="i-lucide-sparkles" aria-hidden="true" />
                <div>
                  <p>From this week last year</p>
                  <strong>The first week you started again.</strong>
                </div>
              </div>
              <div class="lp-timeline-mini">
                <span class="is-active" />
                <span />
                <span />
                <span class="is-wide" />
                <span />
              </div>
            </div>

            <div class="lp-floating-note lp-note-left">
              <strong>47</strong>
              <span>day streak</span>
            </div>
            <div class="lp-floating-note lp-note-right">
              <UIcon name="i-lucide-image" aria-hidden="true" />
              <span>Memory saved</span>
            </div>
          </div>
        </div>
      </section>

      <section class="lp-fragment" aria-labelledby="fragment-title">
        <div class="lp-section-heading lp-reveal">
          <p class="lp-kicker">The real alternative</p>
          <h2 id="fragment-title">Your life is already being captured. It is just scattered.</h2>
          <p>
            Photos, notes, habits, and calendar moments all hold pieces of the story.
            All My Days is where those pieces become one private record.
          </p>
        </div>

        <div class="lp-fragment-grid">
          <article v-for="item in scatteredInputs" :key="item.label" class="lp-fragment-card lp-reveal">
            <UIcon :name="item.icon" aria-hidden="true" />
            <h3>{{ item.label }}</h3>
            <p>{{ item.detail }}</p>
          </article>

          <div class="lp-archive-core lp-reveal" aria-label="All My Days combines scattered inputs">
            <img src="/icon-192.png" alt="" width="52" height="52" aria-hidden="true">
            <strong>One private life archive</strong>
            <span>Journal + habits + mood + media + milestones + timeline</span>
          </div>
        </div>
      </section>

      <section id="proof" class="lp-proof" aria-labelledby="proof-title">
        <div class="lp-proof-intro lp-reveal">
          <p class="lp-kicker">Product proof</p>
          <h2 id="proof-title">Designed around the moments that make someone sign up and keep going.</h2>
          <p>
            These are intentional screenshot slots. Real app captures can drop in later without changing the conversion story.
          </p>
        </div>

        <div class="lp-proof-frames">
          <article v-for="frame in proofFrames" :key="frame.title" class="lp-proof-frame lp-reveal">
            <div class="lp-frame-visual">
              <div class="lp-frame-top">
                <UIcon :name="frame.icon" aria-hidden="true" />
                <span>{{ frame.eyebrow }}</span>
              </div>
              <div class="lp-frame-lines">
                <span v-for="line in frame.lines" :key="line">{{ line }}</span>
              </div>
            </div>
            <div class="lp-frame-copy">
              <p>{{ frame.eyebrow }}</p>
              <h3>{{ frame.title }}</h3>
              <span>{{ frame.body }}</span>
            </div>
          </article>
        </div>
      </section>

      <section id="how-it-works" class="lp-plan" aria-labelledby="plan-title">
        <div class="lp-section-heading lp-reveal">
          <p class="lp-kicker">How it works</p>
          <h2 id="plan-title">A simple plan for turning days into a timeline.</h2>
        </div>

        <div class="lp-plan-grid">
          <article v-for="(step, index) in steps" :key="step.title" class="lp-plan-step lp-reveal">
            <span class="lp-step-number">{{ index + 1 }}</span>
            <h3>{{ step.title }}</h3>
            <p>{{ step.body }}</p>
          </article>
        </div>

        <div class="lp-plan-cta lp-reveal">
          <NuxtLink to="/login?tab=signup" class="lp-btn lp-btn-primary">
            <span>Start Free</span>
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
      </section>

      <section class="lp-compound" aria-labelledby="compound-title">
        <div class="lp-compound-copy lp-reveal">
          <p class="lp-kicker">Why it gets worth paying for</p>
          <h2 id="compound-title">The archive becomes more valuable because you kept showing up.</h2>
          <p>
            The first entry is useful. The hundredth is different. Resurfacing turns old journal notes,
            habit milestones, photos, and My Story moments into reminders you could not have planned.
          </p>
          <p class="lp-plus-note">This is the compounding value Plus should unlock more of over time.</p>
        </div>

        <div class="lp-compound-visual lp-reveal" aria-label="Resurfacing screenshot placeholder">
          <p class="lp-mini-label">Resurfacing screenshot placeholder</p>
          <div class="lp-compound-card is-old">
            <span>365 days ago</span>
            <strong>Started running again.</strong>
          </div>
          <div class="lp-compound-card is-now">
            <span>Today</span>
            <strong>Logged your 100th walk.</strong>
          </div>
          <div class="lp-connection-line" aria-hidden="true" />
        </div>
      </section>

      <section id="privacy" class="lp-privacy" aria-labelledby="privacy-title">
        <div class="lp-privacy-panel lp-reveal">
          <div class="lp-privacy-head">
            <p class="lp-kicker">Trust is the product</p>
            <h2 id="privacy-title">Private enough for the things you would not post anywhere else.</h2>
            <p>
              This category only works if the archive feels safe. Privacy is not footer copy here;
              it is a reason to start.
            </p>
          </div>

          <div class="lp-privacy-grid">
            <article v-for="item in privacyItems" :key="item.title" class="lp-privacy-item">
              <UIcon :name="item.icon" aria-hidden="true" />
              <div>
                <h3>{{ item.title }}</h3>
                <p>{{ item.body }}</p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section class="lp-final" aria-labelledby="final-title">
        <div class="lp-final-inner lp-reveal">
          <p class="lp-kicker">Start before another day disappears</p>
          <h2 id="final-title">Begin your timeline.</h2>
          <p>
            Free to start. Capture one meaningful thing today and let the archive become more valuable from there.
          </p>
          <div class="lp-final-actions">
            <NuxtLink to="/login?tab=signup" class="lp-btn lp-btn-primary lp-btn-large">
              <span>Start Free</span>
              <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
            </NuxtLink>
            <NuxtLink to="/pricing" class="lp-pricing-link">Compare plans</NuxtLink>
          </div>
        </div>
      </section>
    </main>

    <footer class="lp-footer">
      <div class="lp-footer-brand">
        <img src="/icon-192.png" alt="" width="32" height="32" aria-hidden="true">
        <span>All My Days</span>
      </div>
      <nav aria-label="Footer navigation">
        <NuxtLink to="/pricing">Pricing</NuxtLink>
        <NuxtLink to="/privacy">Privacy</NuxtLink>
        <NuxtLink to="/terms">Terms</NuxtLink>
      </nav>
      <p>© 2026 All My Days. A private archive for the days worth keeping.</p>
    </footer>
  </div>
</template>

<style scoped>
.lp-page {
  --lp-bg: #07090d;
  --lp-bg-soft: #0d1219;
  --lp-panel: #111821;
  --lp-panel-2: #151f2b;
  --lp-border: rgb(255 255 255 / 0.11);
  --lp-border-strong: rgb(255 255 255 / 0.18);
  --lp-text: #f7f2e9;
  --lp-muted: #a9b1bd;
  --lp-soft: #697384;
  --lp-blue: #6aa7ff;
  --lp-blue-strong: #2f7df4;
  --lp-green: #9bdca7;
  --lp-warm: #e8c48d;
  --lp-max: 1240px;
  min-height: 100vh;
  background:
    radial-gradient(circle at 12% 8%, rgb(72 108 160 / 0.28), transparent 34rem),
    radial-gradient(circle at 82% 18%, rgb(95 68 132 / 0.16), transparent 30rem),
    linear-gradient(180deg, #06080c 0%, #080c12 42%, #0c1118 100%);
  color: var(--lp-text);
  font-family: var(--font-sans, 'Source Sans 3', system-ui, sans-serif);
  overflow-x: hidden;
}

.lp-page :where(a) {
  color: inherit;
  text-decoration: none;
}

.lp-page :where(button, a) {
  -webkit-tap-highlight-color: transparent;
}

.lp-nav {
  position: fixed;
  z-index: 30;
  top: 16px;
  left: 50%;
  display: flex;
  width: min(calc(100% - 32px), 1180px);
  height: 64px;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 10px 12px 10px 16px;
  border: 1px solid transparent;
  border-radius: 24px;
  transform: translateX(-50%);
  transition: background 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
}

.lp-nav.is-scrolled {
  border-color: var(--lp-border);
  background: rgb(7 10 15 / 0.78);
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.28);
  backdrop-filter: blur(18px);
}

.lp-brand,
.lp-footer-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--lp-text);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: 17px;
  font-weight: 700;
}

.lp-brand img,
.lp-footer-brand img {
  display: block;
  border-radius: 10px;
}

.lp-nav-links {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px;
  border: 1px solid rgb(255 255 255 / 0.08);
  border-radius: 999px;
  background: rgb(255 255 255 / 0.035);
  color: var(--lp-muted);
  font-size: 14px;
}

.lp-nav-links a {
  padding: 7px 12px;
  border-radius: 999px;
  transition: color 140ms ease, background 140ms ease;
}

.lp-nav-links a:hover {
  background: rgb(255 255 255 / 0.07);
  color: var(--lp-text);
}

.lp-nav-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 650;
}

.lp-nav-login {
  color: var(--lp-muted);
}

.lp-nav-login:hover {
  color: var(--lp-text);
}

.lp-nav-cta,
.lp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid transparent;
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  transition: transform 150ms ease, border-color 150ms ease, background 150ms ease, color 150ms ease;
}

.lp-nav-cta {
  min-height: 40px;
  padding: 0 14px;
  border-radius: 14px;
  background: var(--lp-blue);
  color: #04101f;
}

.lp-nav-cta:hover,
.lp-btn-primary:hover {
  transform: translateY(-1px);
  background: #8abbff;
}

.lp-nav-cta:active,
.lp-btn:active {
  transform: translateY(0) scale(0.98);
}

.lp-hero {
  position: relative;
  min-height: 100svh;
  padding: 132px 24px 96px;
  overflow: hidden;
}

.lp-hero-noise {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.38;
  background-image:
    linear-gradient(rgb(255 255 255 / 0.028) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 0.024) 1px, transparent 1px);
  background-size: 64px 64px;
  mask-image: linear-gradient(to bottom, black 0%, black 62%, transparent 100%);
}

.lp-hero-grid {
  position: relative;
  z-index: 1;
  display: grid;
  max-width: var(--lp-max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 1.08fr) minmax(360px, 0.82fr);
  align-items: center;
  gap: 58px;
}

.lp-hero-copy {
  max-width: 710px;
}

.lp-kicker {
  margin: 0 0 18px;
  color: var(--lp-blue);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0;
  text-transform: uppercase;
}

.lp-hero h1,
.lp-section-heading h2,
.lp-proof-intro h2,
.lp-compound-copy h2,
.lp-privacy-head h2,
.lp-final h2 {
  margin: 0;
  color: var(--lp-text);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-weight: 800;
  letter-spacing: 0;
}

.lp-hero h1 {
  max-width: 780px;
  font-size: clamp(48px, 4.8vw, 68px);
  line-height: 1;
}

.lp-hero h1 span {
  display: block;
  color: rgb(247 242 233 / 0.62);
}

.lp-hero-body {
  max-width: 620px;
  margin: 28px 0 0;
  color: #d9dfeb;
  font-size: clamp(19px, 2vw, 24px);
  line-height: 1.42;
}

.lp-tribe {
  margin: 18px 0 0;
  color: var(--lp-warm);
  font-size: 17px;
  line-height: 1.5;
}

.lp-hero-actions,
.lp-final-actions,
.lp-plan-cta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 34px;
}

.lp-btn {
  min-height: 50px;
  padding: 0 20px;
  border-radius: 16px;
  font-size: 15px;
}

.lp-btn-primary {
  background: var(--lp-blue);
  color: #03101f;
  box-shadow: 0 18px 44px rgb(47 125 244 / 0.25);
}

.lp-btn-secondary {
  border-color: var(--lp-border);
  background: rgb(255 255 255 / 0.045);
  color: #e8edf6;
}

.lp-btn-secondary:hover {
  border-color: var(--lp-border-strong);
  background: rgb(255 255 255 / 0.08);
}

.lp-btn-large {
  min-height: 56px;
  padding: 0 24px;
  border-radius: 18px;
}

.lp-proof-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
  color: var(--lp-muted);
  font-size: 14px;
}

.lp-proof-strip span {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 11px;
  border: 1px solid rgb(255 255 255 / 0.08);
  border-radius: 999px;
  background: rgb(255 255 255 / 0.035);
}

.lp-hero-product {
  position: relative;
  min-height: 540px;
  display: grid;
  place-items: center;
}

.lp-phone-shell {
  position: relative;
  width: min(100%, 372px);
  min-height: 532px;
  padding: 18px;
  border: 1px solid rgb(255 255 255 / 0.16);
  border-radius: 38px;
  background:
    linear-gradient(180deg, rgb(255 255 255 / 0.11), rgb(255 255 255 / 0.035)),
    linear-gradient(145deg, #151e2b, #090d14);
  box-shadow:
    0 36px 110px rgb(0 0 0 / 0.48),
    inset 0 1px 0 rgb(255 255 255 / 0.12);
}

.lp-phone-top {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  color: var(--lp-muted);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: 13px;
}

.lp-phone-top strong {
  color: var(--lp-text);
}

.lp-phone-top small {
  justify-self: end;
  font-size: 12px;
}

.lp-day-card,
.lp-memory-card {
  border: 1px solid rgb(255 255 255 / 0.12);
  background: rgb(255 255 255 / 0.06);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.08);
}

.lp-day-card {
  margin-top: 22px;
  padding: 22px;
  border-radius: 26px;
}

.lp-mini-label {
  margin: 0 0 18px;
  color: var(--lp-soft);
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
}

.lp-day-card h2 {
  margin: 0;
  color: var(--lp-text);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: 34px;
  letter-spacing: 0;
}

.lp-day-card p:not(.lp-mini-label) {
  margin: 14px 0 0;
  color: #c9d2df;
  font-size: 16px;
  line-height: 1.5;
}

.lp-mood-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 24px;
}

.lp-mood-row span {
  padding: 8px 10px;
  border: 1px solid rgb(255 255 255 / 0.1);
  border-radius: 999px;
  background: rgb(255 255 255 / 0.05);
  color: #dce4ee;
  font-size: 13px;
  font-weight: 700;
}

.lp-mood-row .lp-mood-good {
  border-color: rgb(155 220 167 / 0.28);
  background: rgb(155 220 167 / 0.14);
  color: var(--lp-green);
}

.lp-memory-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-top: 14px;
  padding: 16px;
  border-radius: 22px;
}

.lp-memory-card > span {
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  color: var(--lp-blue);
}

.lp-memory-card p {
  margin: 0 0 3px;
  color: var(--lp-soft);
  font-size: 13px;
  font-weight: 700;
}

.lp-memory-card strong {
  color: #edf4ff;
  font-size: 15px;
  line-height: 1.35;
}

.lp-timeline-mini {
  display: grid;
  grid-template-columns: 0.6fr 0.9fr 0.7fr 1.4fr 0.5fr;
  align-items: end;
  gap: 8px;
  margin-top: 22px;
  height: 118px;
}

.lp-timeline-mini span {
  display: block;
  border-radius: 999px 999px 12px 12px;
  background: rgb(255 255 255 / 0.09);
}

.lp-timeline-mini span:nth-child(1) { height: 68%; }
.lp-timeline-mini span:nth-child(2) { height: 44%; }
.lp-timeline-mini span:nth-child(3) { height: 84%; }
.lp-timeline-mini span:nth-child(4) { height: 100%; }
.lp-timeline-mini span:nth-child(5) { height: 58%; }
.lp-timeline-mini .is-active {
  background: linear-gradient(180deg, var(--lp-blue), rgb(106 167 255 / 0.2));
}
.lp-timeline-mini .is-wide {
  background: linear-gradient(180deg, rgb(232 196 141 / 0.85), rgb(232 196 141 / 0.16));
}

.lp-floating-note {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid rgb(255 255 255 / 0.16);
  border-radius: 18px;
  background: rgb(11 15 22 / 0.78);
  box-shadow: 0 20px 50px rgb(0 0 0 / 0.34);
  backdrop-filter: blur(16px);
}

.lp-note-left {
  left: 0;
  bottom: 122px;
  padding: 12px 14px;
}

.lp-note-left strong {
  color: var(--lp-warm);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: 30px;
  line-height: 1;
}

.lp-note-left span,
.lp-note-right span {
  color: #dce4ef;
  font-size: 14px;
  font-weight: 700;
}

.lp-note-right {
  right: -10px;
  top: 126px;
  padding: 13px 15px;
}

.lp-note-right > span:first-child {
  width: 20px;
  height: 20px;
  color: var(--lp-blue);
}

.lp-fragment,
.lp-proof,
.lp-plan,
.lp-compound,
.lp-privacy,
.lp-final {
  padding: 112px 24px;
}

.lp-section-heading,
.lp-proof-intro {
  max-width: 760px;
  margin: 0 auto 48px;
  text-align: center;
}

.lp-section-heading h2,
.lp-proof-intro h2,
.lp-compound-copy h2,
.lp-privacy-head h2,
.lp-final h2 {
  font-size: clamp(36px, 5vw, 64px);
  line-height: 1.02;
}

.lp-section-heading p:not(.lp-kicker),
.lp-proof-intro p,
.lp-compound-copy p,
.lp-privacy-head p,
.lp-final p {
  margin: 18px auto 0;
  max-width: 690px;
  color: var(--lp-muted);
  font-size: 19px;
  line-height: 1.58;
}

.lp-fragment-grid {
  position: relative;
  display: grid;
  max-width: var(--lp-max);
  margin: 0 auto;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.lp-fragment-card,
.lp-plan-step,
.lp-proof-frame,
.lp-privacy-panel {
  border: 1px solid var(--lp-border);
  background: linear-gradient(180deg, rgb(255 255 255 / 0.065), rgb(255 255 255 / 0.028));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.07);
}

.lp-fragment-card {
  min-height: 178px;
  padding: 22px;
  border-radius: 24px;
}

.lp-fragment-card > span {
  width: 28px;
  height: 28px;
  color: var(--lp-blue);
}

.lp-fragment-card h3,
.lp-plan-step h3,
.lp-frame-copy h3,
.lp-privacy-item h3 {
  margin: 18px 0 0;
  color: var(--lp-text);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: 21px;
  font-weight: 800;
  line-height: 1.15;
}

.lp-fragment-card p,
.lp-plan-step p,
.lp-frame-copy span,
.lp-privacy-item p {
  margin: 10px 0 0;
  color: var(--lp-muted);
  font-size: 16px;
  line-height: 1.5;
}

.lp-archive-core {
  grid-column: 1 / -1;
  display: grid;
  min-height: 220px;
  place-items: center;
  padding: 36px;
  border: 1px solid rgb(106 167 255 / 0.22);
  border-radius: 32px;
  background:
    radial-gradient(circle at 50% 0%, rgb(106 167 255 / 0.22), transparent 42%),
    linear-gradient(180deg, rgb(18 30 45 / 0.96), rgb(10 14 20 / 0.96));
  text-align: center;
}

.lp-archive-core img {
  margin-bottom: 16px;
  border-radius: 15px;
}

.lp-archive-core strong {
  color: var(--lp-text);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: clamp(28px, 4vw, 48px);
  line-height: 1.05;
}

.lp-archive-core span {
  max-width: 560px;
  margin-top: 12px;
  color: #c5cfdb;
  font-size: 18px;
}

.lp-proof {
  background: linear-gradient(180deg, rgb(255 255 255 / 0.025), transparent);
}

.lp-proof-frames {
  display: grid;
  max-width: var(--lp-max);
  margin: 0 auto;
  gap: 20px;
}

.lp-proof-frame {
  display: grid;
  grid-template-columns: minmax(320px, 0.95fr) minmax(0, 1fr);
  align-items: center;
  gap: 38px;
  min-height: 360px;
  padding: 24px;
  border-radius: 34px;
}

.lp-proof-frame:nth-child(even) {
  grid-template-columns: minmax(0, 1fr) minmax(320px, 0.95fr);
}

.lp-proof-frame:nth-child(even) .lp-frame-visual {
  order: 2;
}

.lp-frame-visual {
  min-height: 312px;
  padding: 22px;
  border: 1px solid rgb(255 255 255 / 0.12);
  border-radius: 28px;
  background:
    linear-gradient(145deg, rgb(255 255 255 / 0.09), transparent),
    var(--lp-bg-soft);
}

.lp-frame-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--lp-soft);
  font-size: 13px;
  font-weight: 800;
  text-transform: uppercase;
}

.lp-frame-top > span:first-child {
  width: 30px;
  height: 30px;
  color: var(--lp-blue);
}

.lp-frame-lines {
  display: grid;
  gap: 12px;
  margin-top: 64px;
}

.lp-frame-lines span {
  display: block;
  padding: 16px 18px;
  border: 1px solid rgb(255 255 255 / 0.09);
  border-radius: 18px;
  background: rgb(255 255 255 / 0.045);
  color: #dde6f2;
  font-size: 16px;
  font-weight: 700;
}

.lp-frame-lines span:nth-child(2) {
  width: 82%;
}

.lp-frame-lines span:nth-child(3) {
  width: 64%;
}

.lp-frame-copy {
  max-width: 460px;
}

.lp-frame-copy p {
  margin: 0 0 12px;
  color: var(--lp-blue);
  font-size: 13px;
  font-weight: 800;
  text-transform: uppercase;
}

.lp-frame-copy h3 {
  margin: 0;
  font-size: clamp(30px, 3.2vw, 46px);
}

.lp-plan-grid {
  display: grid;
  max-width: var(--lp-max);
  margin: 0 auto;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.lp-plan-step {
  padding: 28px;
  border-radius: 28px;
}

.lp-step-number {
  display: inline-grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border-radius: 14px;
  background: rgb(106 167 255 / 0.16);
  color: var(--lp-blue);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-weight: 800;
}

.lp-plan-cta {
  justify-content: center;
}

.lp-compound {
  display: grid;
  max-width: var(--lp-max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 0.85fr) minmax(360px, 1fr);
  align-items: center;
  gap: 72px;
}

.lp-compound-copy p {
  margin-left: 0;
}

.lp-plus-note {
  color: var(--lp-warm) !important;
}

.lp-compound-visual {
  position: relative;
  min-height: 440px;
  padding: 28px;
  border: 1px solid rgb(255 255 255 / 0.13);
  border-radius: 34px;
  background:
    radial-gradient(circle at 20% 12%, rgb(232 196 141 / 0.18), transparent 34%),
    linear-gradient(145deg, rgb(255 255 255 / 0.075), rgb(255 255 255 / 0.025));
}

.lp-compound-card {
  position: absolute;
  width: min(72%, 360px);
  padding: 22px;
  border: 1px solid var(--lp-border);
  border-radius: 24px;
  background: rgb(10 15 22 / 0.82);
  box-shadow: 0 20px 50px rgb(0 0 0 / 0.28);
}

.lp-compound-card span {
  display: block;
  margin-bottom: 8px;
  color: var(--lp-soft);
  font-size: 13px;
  font-weight: 800;
  text-transform: uppercase;
}

.lp-compound-card strong {
  color: var(--lp-text);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-size: 25px;
  line-height: 1.15;
}

.lp-compound-card.is-old {
  left: 28px;
  top: 100px;
}

.lp-compound-card.is-now {
  right: 28px;
  bottom: 52px;
  border-color: rgb(106 167 255 / 0.24);
  background: rgb(18 31 48 / 0.9);
}

.lp-connection-line {
  position: absolute;
  left: 24%;
  right: 24%;
  top: 50%;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgb(106 167 255 / 0.55), transparent);
  transform: rotate(18deg);
}

.lp-privacy-panel {
  max-width: var(--lp-max);
  margin: 0 auto;
  padding: clamp(28px, 5vw, 58px);
  border-radius: 36px;
  background:
    radial-gradient(circle at 100% 0%, rgb(106 167 255 / 0.17), transparent 34%),
    linear-gradient(180deg, rgb(255 255 255 / 0.07), rgb(255 255 255 / 0.03));
}

.lp-privacy-head {
  max-width: 760px;
}

.lp-privacy-head p {
  margin-left: 0;
}

.lp-privacy-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 28px;
  margin-top: 46px;
}

.lp-privacy-item {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding-top: 18px;
  border-top: 1px solid rgb(255 255 255 / 0.1);
}

.lp-privacy-item > span {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  color: var(--lp-blue);
}

.lp-privacy-item h3 {
  margin: 0;
  font-size: 20px;
}

.lp-final {
  padding-bottom: 128px;
  text-align: center;
}

.lp-final-inner {
  max-width: 760px;
  margin: 0 auto;
}

.lp-final-actions {
  justify-content: center;
}

.lp-pricing-link {
  color: var(--lp-muted);
  font-family: var(--font-display, Outfit, system-ui, sans-serif);
  font-weight: 750;
}

.lp-pricing-link:hover {
  color: var(--lp-text);
}

.lp-footer {
  display: grid;
  max-width: var(--lp-max);
  margin: 0 auto;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 24px;
  padding: 28px 24px 44px;
  border-top: 1px solid rgb(255 255 255 / 0.08);
  color: var(--lp-soft);
  font-size: 14px;
}

.lp-footer nav {
  display: flex;
  justify-content: center;
  gap: 18px;
}

.lp-footer a:hover {
  color: var(--lp-text);
}

.lp-footer p {
  justify-self: end;
  margin: 0;
  text-align: right;
}

.lp-reveal {
  opacity: 0;
  transform: translateY(18px);
  transition: opacity 420ms ease, transform 420ms ease;
}

.lp-reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
}

@media (prefers-reduced-motion: reduce) {
  .lp-page *,
  .lp-page *::before,
  .lp-page *::after {
    scroll-behavior: auto !important;
    transition-duration: 1ms !important;
    animation-duration: 1ms !important;
    animation-iteration-count: 1 !important;
  }
}

@media (max-width: 980px) {
  .lp-nav {
    top: 10px;
    width: min(calc(100% - 20px), 760px);
  }

  .lp-nav-links {
    display: none;
  }

  .lp-hero {
    padding-top: 112px;
  }

  .lp-hero-grid,
  .lp-compound {
    grid-template-columns: 1fr;
    gap: 44px;
  }

  .lp-hero h1 {
    font-size: clamp(48px, 12vw, 74px);
  }

  .lp-hero-product {
    min-height: 520px;
  }

  .lp-fragment-grid,
  .lp-plan-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lp-proof-frame,
  .lp-proof-frame:nth-child(even) {
    grid-template-columns: 1fr;
  }

  .lp-proof-frame:nth-child(even) .lp-frame-visual {
    order: initial;
  }

  .lp-footer {
    grid-template-columns: 1fr;
    justify-items: center;
    text-align: center;
  }

  .lp-footer p {
    justify-self: center;
    text-align: center;
  }
}

@media (max-width: 640px) {
  .lp-nav {
    height: 58px;
    border-radius: 20px;
    padding: 8px 8px 8px 12px;
  }

  .lp-brand {
    font-size: 15px;
  }

  .lp-brand img {
    width: 34px;
    height: 34px;
  }

  .lp-nav-login {
    display: none;
  }

  .lp-nav-cta {
    min-height: 38px;
    padding: 0 12px;
    border-radius: 13px;
  }

  .lp-hero {
    min-height: auto;
    padding: 104px 18px 72px;
  }

  .lp-hero h1 {
    font-size: clamp(38px, 11vw, 48px);
    line-height: 1.05;
  }

  .lp-hero-body {
    font-size: 17px;
  }

  .lp-hero-actions,
  .lp-final-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .lp-hero-actions {
    margin-top: 28px;
  }

  .lp-btn {
    width: 100%;
  }

  .lp-hero-product {
    min-height: auto;
    padding: 16px 0 40px;
  }

  .lp-phone-shell {
    min-height: 500px;
    border-radius: 30px;
  }

  .lp-floating-note {
    position: static;
    margin-top: 12px;
  }

  .lp-note-left,
  .lp-note-right {
    justify-self: center;
  }

  .lp-fragment,
  .lp-proof,
  .lp-plan,
  .lp-compound,
  .lp-privacy,
  .lp-final {
    padding: 74px 18px;
  }

  .lp-section-heading,
  .lp-proof-intro {
    margin-bottom: 34px;
    text-align: left;
  }

  .lp-section-heading p:not(.lp-kicker),
  .lp-proof-intro p,
  .lp-compound-copy p,
  .lp-privacy-head p,
  .lp-final p {
    font-size: 17px;
  }

  .lp-fragment-grid,
  .lp-plan-grid,
  .lp-privacy-grid {
    grid-template-columns: 1fr;
  }

  .lp-archive-core {
    min-height: 190px;
    padding: 28px 20px;
  }

  .lp-proof-frame {
    gap: 22px;
    min-height: auto;
    padding: 16px;
    border-radius: 26px;
  }

  .lp-frame-visual {
    min-height: 260px;
    border-radius: 22px;
  }

  .lp-frame-lines {
    margin-top: 42px;
  }

  .lp-compound {
    padding-left: 18px;
    padding-right: 18px;
  }

  .lp-compound-visual {
    min-height: 390px;
    padding: 20px;
  }

  .lp-compound-card {
    width: calc(100% - 40px);
  }

  .lp-compound-card.is-old,
  .lp-compound-card.is-now {
    left: 20px;
    right: auto;
  }

  .lp-connection-line {
    display: none;
  }

  .lp-privacy-panel {
    border-radius: 28px;
  }
}
</style>
