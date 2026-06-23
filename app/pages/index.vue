<script setup lang="ts">
definePageMeta({ layout: false, ssr: true })

useHead({
  title: 'All My Days — Your private life archive',
  meta: [
    {
      name: 'description',
      content: 'Log your mood, tick a habit, write one line — in under 20 seconds. All My Days turns scattered moments into a private life archive that gets better over time.'
    },
    { property: 'og:title', content: 'All My Days — Your private life archive' },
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

const onScroll = () => {
  isScrolled.value = window.scrollY > 24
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
      { threshold: 0.08, rootMargin: '0px 0px -32px 0px' }
    )
    pageEl.value?.querySelectorAll('.reveal').forEach((node) => revealObserver?.observe(node))
  } else {
    pageEl.value?.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'))
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  revealObserver?.disconnect()
})
</script>

<template>
  <div ref="pageEl" class="lp">

    <!-- ── NAV ─────────────────────────────────────────────────── -->
    <nav class="lp-nav" :class="{ scrolled: isScrolled }" aria-label="Main navigation">
      <NuxtLink to="/" class="lp-brand" aria-label="All My Days home">
        <img src="/icon-192.png" alt="" width="36" height="36" aria-hidden="true">
        <span>All My Days</span>
      </NuxtLink>

      <div class="lp-nav-links" role="list">
        <NuxtLink to="#product" role="listitem">Product</NuxtLink>
        <NuxtLink to="#privacy" role="listitem">Privacy</NuxtLink>
        <NuxtLink to="/pricing" role="listitem">Pricing</NuxtLink>
      </div>

      <div class="lp-nav-end">
        <NuxtLink to="/login" class="lp-nav-signin">Sign in</NuxtLink>
        <NuxtLink to="/login?tab=signup" class="lp-btn-nav">
          Start Free
          <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
    </nav>

    <main>

      <!-- ── HERO ───────────────────────────────────────────────── -->
      <section class="lp-hero" aria-labelledby="hero-h1">
        <div class="lp-hero-glow" aria-hidden="true" />
        <div class="lp-hero-grain" aria-hidden="true" />

        <div class="lp-hero-inner">
          <!-- Left: copy -->
          <div class="lp-hero-copy">
            <p class="lp-kicker reveal" style="--delay: 0ms">Private life archive</p>
            <h1 id="hero-h1" class="reveal" style="--delay: 80ms">
              You're already living<br>
              <em>a remarkable story.</em><br>
              <span class="lp-h1-dim">You just can't see it yet.</span>
            </h1>
            <p class="lp-hero-body reveal" style="--delay: 180ms">
              Log your mood, tick a habit, write one line — in under 20 seconds.
              Watch your days become a private archive you can actually revisit.
            </p>
            <p class="lp-tribe reveal" style="--delay: 260ms">For people who believe their days are worth remembering.</p>

            <div class="lp-hero-ctas reveal" style="--delay: 340ms" aria-label="Get started">
              <NuxtLink to="/login?tab=signup" class="lp-btn-primary">
                Start Free
                <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
              </NuxtLink>
              <NuxtLink to="/pricing" class="lp-btn-ghost">See pricing</NuxtLink>
            </div>

            <p class="lp-social-proof reveal" style="--delay: 420ms">
              <UIcon name="i-lucide-users" aria-hidden="true" class="lp-proof-icon" />
              Joined by 2,400+ people building their archive
            </p>
          </div>

          <!-- Right: product card -->
          <div class="lp-hero-product reveal" style="--delay: 120ms" aria-label="App preview">
            <div class="lp-phone">
              <div class="lp-phone-bar">
                <span class="lp-phone-dot" />
                <strong>Today</strong>
                <small>June 23</small>
              </div>

              <div class="lp-journal-card">
                <div class="lp-jc-date">
                  <span class="lp-jc-month">Jun</span>
                  <strong class="lp-jc-day">23</strong>
                </div>
                <div class="lp-jc-body">
                  <p class="lp-jc-entry">Felt clear after a long walk. The reading streak held.</p>
                  <div class="lp-jc-tags">
                    <span class="lp-tag lp-tag-green">Calm</span>
                    <span class="lp-tag">Read</span>
                    <span class="lp-tag">Walk</span>
                  </div>
                </div>
              </div>

              <div class="lp-habit-row">
                <div class="lp-habit-item is-done">
                  <UIcon name="i-lucide-check" aria-hidden="true" />
                  <span>Morning pages</span>
                </div>
                <div class="lp-habit-item is-done">
                  <UIcon name="i-lucide-check" aria-hidden="true" />
                  <span>30 min walk</span>
                </div>
                <div class="lp-habit-item">
                  <span class="lp-habit-circle" />
                  <span>Evening reading</span>
                </div>
              </div>

              <div class="lp-memory-resurface">
                <UIcon name="i-lucide-sparkles" aria-hidden="true" class="lp-resurface-icon" />
                <div class="lp-resurface-text">
                  <p>From this week last year</p>
                  <strong>The first week you started again.</strong>
                </div>
              </div>

              <div class="lp-mini-timeline" aria-hidden="true">
                <span style="height:52%" />
                <span style="height:38%" />
                <span style="height:74%" class="lp-bar-accent" />
                <span style="height:90%" class="lp-bar-warm" />
                <span style="height:62%" />
                <span style="height:44%" />
                <span style="height:80%" class="lp-bar-accent" />
              </div>
            </div>

            <div class="lp-badge lp-badge-streak" aria-label="47 day streak">
              <strong>47</strong>
              <span>day streak</span>
            </div>
            <div class="lp-badge lp-badge-memory" aria-label="Memory surfaced">
              <UIcon name="i-lucide-history" aria-hidden="true" />
              <span>1 year ago today</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ── POSITIONING BRIDGE ─────────────────────────────────── -->
      <section class="lp-bridge" aria-labelledby="bridge-h2">
        <div class="lp-bridge-inner reveal">
          <div class="lp-bridge-copy">
            <p class="lp-kicker">The real alternative</p>
            <h2 id="bridge-h2">Your camera roll, notes app, and habit tracker each hold a piece.</h2>
            <p>All My Days is where those pieces become one private record — and where the story can surface again.</p>
          </div>
          <div class="lp-bridge-diagram" aria-hidden="true">
            <div class="lp-fragment-node">
              <UIcon name="i-lucide-camera" />
              <span>Camera roll</span>
            </div>
            <div class="lp-fragment-node">
              <UIcon name="i-lucide-notebook-pen" />
              <span>Notes app</span>
            </div>
            <div class="lp-bridge-core">
              <img src="/icon-192.png" alt="" width="44" height="44">
              <strong>All My Days</strong>
            </div>
            <div class="lp-fragment-node">
              <UIcon name="i-lucide-circle-check" />
              <span>Habit tracker</span>
            </div>
            <div class="lp-fragment-node">
              <UIcon name="i-lucide-calendar-days" />
              <span>Calendar</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ── RESURFACING (Primary feature, full section) ─────────── -->
      <section id="product" class="lp-resurface-section" aria-labelledby="resurface-h2">
        <div class="lp-resurface-inner">
          <div class="lp-resurface-visual reveal">
            <div class="lp-rs-card lp-rs-past">
              <span class="lp-rs-label">365 days ago</span>
              <strong class="lp-rs-quote">Started running again. Felt like myself for the first time in months.</strong>
              <div class="lp-rs-tags">
                <span class="lp-tag lp-tag-green">Hopeful</span>
                <span class="lp-tag">Run</span>
              </div>
            </div>
            <div class="lp-rs-connector" aria-hidden="true">
              <span class="lp-rs-dot" /><span class="lp-rs-line" /><span class="lp-rs-dot" />
            </div>
            <div class="lp-rs-card lp-rs-now">
              <span class="lp-rs-label">Today</span>
              <strong class="lp-rs-quote">Logged your 100th walk. A year ago you wrote about starting again.</strong>
              <div class="lp-rs-tags">
                <span class="lp-tag lp-tag-blue">100 walks</span>
              </div>
            </div>
          </div>

          <div class="lp-resurface-copy reveal">
            <p class="lp-kicker">From your archive</p>
            <h2 id="resurface-h2">The archive gets more valuable the longer you keep it.</h2>
            <p>
              The first entry is useful. The hundredth is different.
              Resurfacing turns old journal notes, habit milestones, and photos
              into reminders you could not have planned for yourself.
            </p>
            <p class="lp-plus-seed">
              The longer your archive grows, the more this surprises you. This is what Plus unlocks.
            </p>
            <NuxtLink to="/login?tab=signup" class="lp-btn-primary">
              Start your archive
              <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
            </NuxtLink>
          </div>
        </div>
      </section>

      <!-- ── CAPTURE TRIO ───────────────────────────────────────── -->
      <section class="lp-trio" aria-label="Core features">
        <div class="lp-trio-inner">
          <div class="lp-trio-heading reveal">
            <p class="lp-kicker">Built for daily use</p>
            <h2>Three things to capture. One place to keep them.</h2>
          </div>

          <div class="lp-trio-grid">
            <article class="lp-trio-item reveal">
              <div class="lp-trio-icon">
                <UIcon name="i-lucide-book-open" aria-hidden="true" />
              </div>
              <div class="lp-trio-text">
                <h3>Journal</h3>
                <p>One honest line a day. Or more when it matters. The entry is always there when you want to look back.</p>
              </div>
            </article>

            <div class="lp-trio-divider" aria-hidden="true" />

            <article class="lp-trio-item reveal">
              <div class="lp-trio-icon">
                <UIcon name="i-lucide-zap" aria-hidden="true" />
              </div>
              <div class="lp-trio-text">
                <h3>Habits</h3>
                <p>Three tracked is three changed. Streaks build without becoming the point. The archive shows the pattern.</p>
              </div>
            </article>

            <div class="lp-trio-divider" aria-hidden="true" />

            <article class="lp-trio-item reveal">
              <div class="lp-trio-icon">
                <UIcon name="i-lucide-sun-medium" aria-hidden="true" />
              </div>
              <div class="lp-trio-text">
                <h3>Mood</h3>
                <p>A word. A colour. A dot on the timeline. Tiny signals compound into a pattern you can actually see.</p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- ── PRIVACY ─────────────────────────────────────────────── -->
      <section id="privacy" class="lp-privacy" aria-labelledby="privacy-h2">
        <div class="lp-privacy-inner">
          <div class="lp-privacy-panel reveal">
            <div class="lp-privacy-left">
              <p class="lp-kicker">Trust is the product</p>
              <h2 id="privacy-h2">Private enough for the things you wouldn't post anywhere else.</h2>
              <p>
                This category only works if the archive feels genuinely safe.
                Privacy is not footer copy here — it is a reason to start.
              </p>

              <ul class="lp-privacy-list" aria-label="Privacy guarantees">
                <li>
                  <UIcon name="i-lucide-lock-keyhole" aria-hidden="true" />
                  <div>
                    <strong>Private by default</strong>
                    <span>Your journal, habits, and timeline are visible only to you. Always.</span>
                  </div>
                </li>
                <li>
                  <UIcon name="i-lucide-download" aria-hidden="true" />
                  <div>
                    <strong>Your data is yours</strong>
                    <span>Export your full archive and leave anytime. No lock-in.</span>
                  </div>
                </li>
                <li>
                  <UIcon name="i-lucide-badge-x" aria-hidden="true" />
                  <div>
                    <strong>No ads. No selling. No training.</strong>
                    <span>Your entries are never used for advertising or to train AI models.</span>
                  </div>
                </li>
                <li>
                  <UIcon name="i-lucide-sparkles" aria-hidden="true" />
                  <div>
                    <strong>Optional AI</strong>
                    <span>AI features are opt-in and only process what that feature needs.</span>
                  </div>
                </li>
              </ul>
            </div>

            <div class="lp-privacy-right">
              <div class="lp-testimonial">
                <p class="lp-quote-mark" aria-hidden="true">"</p>
                <blockquote>
                  I write things in here I wouldn't put anywhere else.
                  Knowing it's private changes what I'm willing to capture.
                </blockquote>
                <cite>— Early user, 14-month archive</cite>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ── FINAL CTA ───────────────────────────────────────────── -->
      <section class="lp-final" aria-labelledby="final-h2">
        <div class="lp-final-glow" aria-hidden="true" />
        <div class="lp-final-inner reveal">
          <p class="lp-kicker">Start before another day disappears</p>
          <h2 id="final-h2"><em>Begin your timeline.</em></h2>
          <p class="lp-final-body">
            Free to start. Plus from $5/month. Lifetime from $140.
          </p>
          <div class="lp-final-ctas">
            <NuxtLink to="/login?tab=signup" class="lp-btn-primary lp-btn-large">
              Start Free
              <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
            </NuxtLink>
            <NuxtLink to="/pricing" class="lp-compare-link">
              Compare plans
              <UIcon name="i-lucide-chevron-right" aria-hidden="true" />
            </NuxtLink>
          </div>
          <div class="lp-platform-strip" aria-label="Available platforms">
            <span>
              <UIcon name="i-lucide-globe" aria-hidden="true" />
              Web
            </span>
            <span class="lp-platform-soon">
              <UIcon name="i-lucide-smartphone" aria-hidden="true" />
              iOS — coming soon
            </span>
            <span class="lp-platform-soon">
              <UIcon name="i-lucide-smartphone" aria-hidden="true" />
              Android — coming soon
            </span>
          </div>
        </div>
      </section>

    </main>

    <!-- ── FOOTER ─────────────────────────────────────────────────── -->
    <footer class="lp-footer">
      <div class="lp-footer-brand">
        <img src="/icon-192.png" alt="" width="28" height="28" aria-hidden="true">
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
/* ─── TOKENS ──────────────────────────────────────────────────────── */
.lp {
  --bg:        #06080c;
  --bg-soft:   #0b0f17;
  --bg-panel:  #0f1520;
  --bg-raised: #131c28;
  --border:    rgb(255 255 255 / 0.10);
  --border-md: rgb(255 255 255 / 0.16);
  --text:      #f0ece4;
  --muted:     #9baab8;
  --soft:      #5d6e7e;
  --blue:      #5d9fff;
  --blue-dim:  rgb(93 159 255 / 0.18);
  --green:     #7fd4a0;
  --warm:      #d9b97a;
  --max:       1240px;

  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans, 'Source Sans 3', system-ui, sans-serif);
  min-height: 100vh;
  overflow-x: hidden;
}

.lp :where(a) {
  color: inherit;
  text-decoration: none;
}

.lp :where(button, a) {
  -webkit-tap-highlight-color: transparent;
}

/* ─── NAV ─────────────────────────────────────────────────────────── */
.lp-nav {
  position: fixed;
  z-index: 40;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: min(calc(100% - 32px), 1200px);
  height: 60px;
  padding: 0 12px 0 16px;
  border: 1px solid transparent;
  border-radius: 22px;
  transition: background 200ms ease, border-color 200ms ease, box-shadow 200ms ease, backdrop-filter 200ms ease;
}

.lp-nav.scrolled {
  background: rgb(6 8 12 / 0.82);
  border-color: var(--border);
  box-shadow: 0 20px 56px rgb(0 0 0 / 0.32);
  backdrop-filter: blur(20px);
}

.lp-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 16px;
  font-weight: 750;
  color: var(--text);
  white-space: nowrap;
}

.lp-brand img {
  border-radius: 10px;
  display: block;
}

.lp-nav-links {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: 999px;
  background: rgb(255 255 255 / 0.03);
}

.lp-nav-links a {
  padding: 6px 14px;
  border-radius: 999px;
  color: var(--muted);
  font-size: 14px;
  font-weight: 550;
  transition: color 120ms, background 120ms;
}

.lp-nav-links a:hover {
  color: var(--text);
  background: rgb(255 255 255 / 0.07);
}

.lp-nav-end {
  display: flex;
  align-items: center;
  gap: 10px;
}

.lp-nav-signin {
  color: var(--muted);
  font-size: 14px;
  font-weight: 550;
  transition: color 120ms;
}

.lp-nav-signin:hover {
  color: var(--text);
}

.lp-btn-nav {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 14px;
  border-radius: 13px;
  background: var(--blue);
  color: #02101e;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  transition: transform 140ms ease, background 140ms ease;
}

.lp-btn-nav:hover {
  background: #7db4ff;
  transform: translateY(-1px);
}

.lp-btn-nav:active {
  transform: translateY(0) scale(0.98);
}

/* ─── SHARED BUTTONS ──────────────────────────────────────────────── */
.lp-btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 50px;
  padding: 0 22px;
  border-radius: 16px;
  background: var(--blue);
  color: #02101e;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 16px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 16px 40px rgb(93 159 255 / 0.22);
  transition: transform 140ms ease, background 140ms ease, box-shadow 140ms ease;
}

.lp-btn-primary:hover {
  background: #7db4ff;
  transform: translateY(-2px);
  box-shadow: 0 24px 52px rgb(93 159 255 / 0.30);
}

.lp-btn-primary:active {
  transform: translateY(0) scale(0.98);
}

.lp-btn-large {
  min-height: 58px;
  padding: 0 28px;
  border-radius: 20px;
  font-size: 18px;
}

.lp-btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 50px;
  padding: 0 20px;
  border: 1px solid var(--border-md);
  border-radius: 16px;
  background: rgb(255 255 255 / 0.04);
  color: #cdd8e6;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 16px;
  font-weight: 600;
  line-height: 1;
  transition: border-color 140ms, background 140ms, transform 140ms;
}

.lp-btn-ghost:hover {
  border-color: rgb(255 255 255 / 0.28);
  background: rgb(255 255 255 / 0.07);
  transform: translateY(-1px);
}

.lp-kicker {
  display: block;
  margin: 0 0 16px;
  color: var(--blue);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

/* ─── HERO ────────────────────────────────────────────────────────── */
.lp-hero {
  position: relative;
  min-height: 100svh;
  padding: 128px 24px 80px;
  overflow: hidden;
}

.lp-hero-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 72% 62% at 22% 0%, rgb(60 100 180 / 0.26), transparent),
    radial-gradient(ellipse 48% 38% at 78% 12%, rgb(90 55 140 / 0.14), transparent);
}

.lp-hero-grain {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.32;
  background-image:
    linear-gradient(rgb(255 255 255 / 0.022) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 0.018) 1px, transparent 1px);
  background-size: 56px 56px;
  mask-image: linear-gradient(180deg, black 0%, black 55%, transparent 100%);
}

.lp-hero-inner {
  position: relative;
  z-index: 1;
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 1.1fr) minmax(320px, 0.88fr);
  align-items: center;
  gap: 56px;
}

.lp-hero-copy {
  max-width: 680px;
}

.lp-hero h1 {
  margin: 0;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(46px, 4.8vw, 70px);
  font-weight: 800;
  line-height: 1.02;
  letter-spacing: -0.5px;
  color: var(--text);
}

.lp-hero h1 em {
  font-style: italic;
  color: #c5deff;
}

.lp-h1-dim {
  color: rgb(240 236 228 / 0.52);
}

.lp-hero-body {
  margin: 26px 0 0;
  color: #c8d4e0;
  font-size: clamp(18px, 2vw, 22px);
  line-height: 1.48;
  max-width: 580px;
}

.lp-tribe {
  margin: 16px 0 0;
  color: var(--warm);
  font-size: 16px;
  line-height: 1.5;
  font-weight: 500;
}

.lp-hero-ctas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 32px;
}

.lp-social-proof {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 20px 0 0;
  color: var(--soft);
  font-size: 14px;
}

.lp-proof-icon {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
}

/* ─── HERO PRODUCT CARD ───────────────────────────────────────────── */
.lp-hero-product {
  position: relative;
}

.lp-phone {
  position: relative;
  width: min(100%, 360px);
  margin: 0 auto;
  padding: 16px;
  border: 1px solid var(--border-md);
  border-radius: 36px;
  background:
    linear-gradient(165deg, rgb(255 255 255 / 0.09) 0%, transparent 40%),
    linear-gradient(180deg, #0f1824, #080e16);
  box-shadow:
    0 40px 120px rgb(0 0 0 / 0.52),
    inset 0 1px 0 rgb(255 255 255 / 0.10);
}

.lp-phone-bar {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  color: var(--muted);
  font-size: 12px;
}

.lp-phone-bar strong {
  color: var(--text);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 14px;
  justify-self: center;
}

.lp-phone-dot {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(255 255 255 / 0.14);
}

.lp-journal-card {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 18px;
  border: 1px solid rgb(255 255 255 / 0.10);
  border-radius: 24px;
  background: rgb(255 255 255 / 0.055);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.07);
}

.lp-jc-date {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 0 0 auto;
  padding: 6px 10px;
  border: 1px solid rgb(255 255 255 / 0.10);
  border-radius: 14px;
  background: rgb(255 255 255 / 0.06);
}

.lp-jc-month {
  color: var(--blue);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.lp-jc-day {
  color: var(--text);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 28px;
  font-weight: 800;
  line-height: 1;
  margin-top: 2px;
}

.lp-jc-body {
  flex: 1;
  min-width: 0;
}

.lp-jc-entry {
  margin: 0 0 12px;
  color: #cdd8e7;
  font-size: 14px;
  line-height: 1.5;
}

.lp-jc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lp-tag {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border: 1px solid rgb(255 255 255 / 0.10);
  border-radius: 999px;
  background: rgb(255 255 255 / 0.055);
  color: #c8d4e0;
  font-size: 12px;
  font-weight: 650;
}

.lp-tag-green {
  border-color: rgb(127 212 160 / 0.28);
  background: rgb(127 212 160 / 0.12);
  color: var(--green);
}

.lp-tag-blue {
  border-color: rgb(93 159 255 / 0.28);
  background: rgb(93 159 255 / 0.12);
  color: var(--blue);
}

.lp-habit-row {
  display: grid;
  gap: 6px;
  margin-top: 10px;
}

.lp-habit-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: 16px;
  background: rgb(255 255 255 / 0.03);
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
}

.lp-habit-item.is-done {
  color: var(--green);
  border-color: rgb(127 212 160 / 0.16);
  background: rgb(127 212 160 / 0.06);
}

.lp-habit-item.is-done > span:first-child {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
}

.lp-habit-circle {
  display: block;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  border: 2px solid rgb(255 255 255 / 0.20);
  border-radius: 50%;
}

.lp-memory-resurface {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 10px;
  padding: 14px;
  border: 1px solid rgb(93 159 255 / 0.18);
  border-radius: 20px;
  background: rgb(93 159 255 / 0.07);
}

.lp-resurface-icon {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  color: var(--blue);
  margin-top: 1px;
}

.lp-resurface-text p {
  margin: 0 0 3px;
  color: var(--soft);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.lp-resurface-text strong {
  color: #ddeeff;
  font-size: 13px;
  line-height: 1.4;
}

.lp-mini-timeline {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  align-items: flex-end;
  gap: 5px;
  margin-top: 14px;
  height: 52px;
}

.lp-mini-timeline span {
  display: block;
  border-radius: 6px 6px 4px 4px;
  background: rgb(255 255 255 / 0.08);
}

.lp-bar-accent {
  background: linear-gradient(180deg, var(--blue), rgb(93 159 255 / 0.18));
}

.lp-bar-warm {
  background: linear-gradient(180deg, var(--warm), rgb(217 185 122 / 0.18));
}

/* Floating badges */
.lp-badge {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--border-md);
  border-radius: 18px;
  background: rgb(8 12 20 / 0.80);
  backdrop-filter: blur(16px);
  box-shadow: 0 16px 48px rgb(0 0 0 / 0.36);
  white-space: nowrap;
}

.lp-badge-streak {
  left: -20px;
  bottom: 110px;
  padding: 12px 16px;
  flex-direction: column;
  align-items: flex-start;
}

.lp-badge-streak strong {
  color: var(--warm);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 32px;
  font-weight: 800;
  line-height: 1;
}

.lp-badge-streak span,
.lp-badge-memory span {
  color: #cdd8e8;
  font-size: 13px;
  font-weight: 600;
}

.lp-badge-memory {
  right: -12px;
  top: 108px;
  padding: 11px 15px;
}

.lp-badge-memory > span:first-child {
  width: 18px;
  height: 18px;
  color: var(--blue);
}

/* ─── REVEAL ANIMATION ────────────────────────────────────────────── */
.reveal {
  opacity: 0;
  transform: translateY(20px);
  transition:
    opacity 500ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 500ms cubic-bezier(0.22, 1, 0.36, 1);
  transition-delay: var(--delay, 0ms);
}

.reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
}

/* ─── POSITIONING BRIDGE ─────────────────────────────────────────── */
.lp-bridge {
  padding: 96px 24px;
  background: linear-gradient(180deg, transparent, var(--bg-soft) 30%, var(--bg-soft) 70%, transparent);
}

.lp-bridge-inner {
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 72px;
}

.lp-bridge-copy h2 {
  margin: 0 0 16px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(28px, 3.2vw, 44px);
  font-weight: 800;
  line-height: 1.08;
  color: var(--text);
}

.lp-bridge-copy p {
  margin: 0;
  color: var(--muted);
  font-size: 18px;
  line-height: 1.6;
}

.lp-bridge-diagram {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  grid-template-rows: 1fr 1fr;
  align-items: center;
  justify-items: center;
  gap: 16px 12px;
  padding: 32px;
  border: 1px solid var(--border);
  border-radius: 28px;
  background:
    radial-gradient(circle at 50% 50%, rgb(93 159 255 / 0.07), transparent 70%),
    linear-gradient(180deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.015));
}

.lp-bridge-core {
  grid-column: 2;
  grid-row: 1 / 3;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px;
  border: 1px solid rgb(93 159 255 / 0.24);
  border-radius: 20px;
  background:
    radial-gradient(circle at 50% 0%, rgb(93 159 255 / 0.18), transparent 60%),
    rgb(10 16 26 / 0.9);
}

.lp-bridge-core img {
  border-radius: 12px;
}

.lp-bridge-core strong {
  color: var(--text);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 13px;
  font-weight: 700;
  text-align: center;
}

.lp-fragment-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.lp-fragment-node > span:first-child {
  width: 22px;
  height: 22px;
  color: var(--soft);
}

.lp-fragment-node > span:last-child {
  color: var(--soft);
  font-size: 12px;
  font-weight: 600;
  text-align: center;
}

/* ─── RESURFACING SECTION ────────────────────────────────────────── */
.lp-resurface-section {
  padding: 108px 24px;
  background:
    radial-gradient(ellipse 80% 50% at 20% 50%, rgb(60 90 160 / 0.12), transparent),
    linear-gradient(180deg, transparent, var(--bg-soft) 20%, var(--bg-soft) 80%, transparent);
}

.lp-resurface-inner {
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1fr);
  align-items: center;
  gap: 80px;
}

.lp-resurface-visual {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0;
}

.lp-rs-card {
  width: 100%;
  max-width: 420px;
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: 24px;
  background: rgb(255 255 255 / 0.04);
}

.lp-rs-card.lp-rs-past {
  background:
    linear-gradient(145deg, rgb(255 255 255 / 0.07), rgb(255 255 255 / 0.025));
}

.lp-rs-card.lp-rs-now {
  border-color: rgb(93 159 255 / 0.24);
  background:
    radial-gradient(circle at 100% 0%, rgb(93 159 255 / 0.12), transparent 50%),
    linear-gradient(145deg, rgb(93 159 255 / 0.08), rgb(93 159 255 / 0.025));
  animation: float 6s ease-in-out infinite;
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50%       { transform: translateY(-8px); }
}

.lp-rs-label {
  display: block;
  margin-bottom: 10px;
  color: var(--soft);
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.10em;
}

.lp-rs-quote {
  display: block;
  color: var(--text);
  font-size: 17px;
  line-height: 1.45;
  font-weight: 600;
  margin-bottom: 14px;
}

.lp-rs-tags {
  display: flex;
  gap: 6px;
}

.lp-rs-connector {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 0;
}

.lp-rs-dot {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--blue);
  opacity: 0.5;
}

.lp-rs-line {
  display: block;
  width: 1px;
  height: 32px;
  background: linear-gradient(180deg, var(--blue), transparent);
  opacity: 0.4;
}

.lp-resurface-copy h2 {
  margin: 0 0 18px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(30px, 3.4vw, 50px);
  font-weight: 800;
  line-height: 1.05;
  color: var(--text);
}

.lp-resurface-copy p {
  margin: 0 0 16px;
  color: var(--muted);
  font-size: 18px;
  line-height: 1.6;
}

.lp-plus-seed {
  color: var(--warm) !important;
  font-size: 16px !important;
  font-weight: 600;
  margin-bottom: 28px !important;
}

/* ─── CAPTURE TRIO ────────────────────────────────────────────────── */
.lp-trio {
  padding: 100px 24px;
}

.lp-trio-inner {
  max-width: var(--max);
  margin: 0 auto;
}

.lp-trio-heading {
  max-width: 640px;
  margin: 0 auto 64px;
  text-align: center;
}

.lp-trio-heading h2 {
  margin: 0;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(30px, 3.4vw, 48px);
  font-weight: 800;
  line-height: 1.06;
  color: var(--text);
}

.lp-trio-grid {
  display: grid;
  grid-template-columns: 1fr 1px 1fr 1px 1fr;
  align-items: start;
  gap: 0;
  padding: 48px 32px;
  border: 1px solid var(--border);
  border-radius: 32px;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.015));
}

.lp-trio-divider {
  align-self: stretch;
  background: var(--border);
  margin: 8px 32px;
}

.lp-trio-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
  padding: 0 20px;
}

.lp-trio-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border: 1px solid var(--border-md);
  border-radius: 16px;
  background: var(--blue-dim);
  color: var(--blue);
}

.lp-trio-icon > span {
  width: 22px;
  height: 22px;
}

.lp-trio-text h3 {
  margin: 0 0 10px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 22px;
  font-weight: 800;
  color: var(--text);
}

.lp-trio-text p {
  margin: 0;
  color: var(--muted);
  font-size: 16px;
  line-height: 1.6;
}

/* ─── PRIVACY ─────────────────────────────────────────────────────── */
.lp-privacy {
  padding: 100px 24px;
}

.lp-privacy-inner {
  max-width: var(--max);
  margin: 0 auto;
}

.lp-privacy-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(280px, 0.9fr);
  gap: 72px;
  padding: clamp(32px, 5vw, 64px);
  border: 1px solid var(--border);
  border-radius: 36px;
  background:
    radial-gradient(ellipse 60% 40% at 100% 0%, rgb(93 159 255 / 0.11), transparent),
    linear-gradient(180deg, rgb(255 255 255 / 0.055), rgb(255 255 255 / 0.022));
}

.lp-privacy-left h2 {
  margin: 0 0 14px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(26px, 3vw, 40px);
  font-weight: 800;
  line-height: 1.1;
  color: var(--text);
}

.lp-privacy-left > p {
  margin: 0 0 36px;
  color: var(--muted);
  font-size: 17px;
  line-height: 1.6;
}

.lp-privacy-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 20px;
}

.lp-privacy-list li {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
}

.lp-privacy-list li > span:first-child {
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  color: var(--blue);
  margin-top: 2px;
}

.lp-privacy-list strong {
  display: block;
  margin-bottom: 3px;
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
}

.lp-privacy-list span {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.55;
}

/* Testimonial */
.lp-privacy-right {
  display: flex;
  align-items: center;
}

.lp-testimonial {
  position: relative;
  padding: 32px;
  border: 1px solid var(--border-md);
  border-radius: 28px;
  background: rgb(255 255 255 / 0.03);
}

.lp-quote-mark {
  margin: 0 0 16px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 72px;
  font-weight: 800;
  line-height: 0.7;
  color: var(--blue);
  opacity: 0.35;
  display: block;
}

.lp-testimonial blockquote {
  margin: 0 0 20px;
  color: #dce8f4;
  font-size: clamp(17px, 1.8vw, 22px);
  font-style: italic;
  line-height: 1.55;
  font-weight: 400;
}

.lp-testimonial cite {
  display: block;
  color: var(--soft);
  font-size: 13px;
  font-style: normal;
  font-weight: 600;
}

/* ─── FINAL CTA ───────────────────────────────────────────────────── */
.lp-final {
  position: relative;
  padding: 120px 24px 140px;
  text-align: center;
  overflow: hidden;
}

.lp-final-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse 60% 60% at 50% 60%, rgb(60 100 180 / 0.18), transparent);
}

.lp-final-inner {
  position: relative;
  z-index: 1;
  max-width: 680px;
  margin: 0 auto;
}

.lp-final h2 {
  margin: 0 0 18px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(44px, 5.5vw, 76px);
  font-weight: 800;
  line-height: 1;
  color: var(--text);
}

.lp-final h2 em {
  font-style: italic;
  color: #c5deff;
}

.lp-final-body {
  margin: 0 auto 36px;
  max-width: 480px;
  color: var(--muted);
  font-size: 18px;
  line-height: 1.5;
}

.lp-final-ctas {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 14px;
  margin-bottom: 40px;
}

.lp-compare-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--muted);
  font-size: 15px;
  font-weight: 600;
  transition: color 140ms;
}

.lp-compare-link:hover {
  color: var(--text);
}

.lp-compare-link > span {
  width: 16px;
  height: 16px;
}

.lp-platform-strip {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
}

.lp-platform-strip span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: rgb(255 255 255 / 0.03);
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
}

.lp-platform-strip span > .u-icon,
.lp-platform-strip span > span:first-child {
  width: 15px;
  height: 15px;
}

.lp-platform-soon {
  opacity: 0.55;
}

/* ─── FOOTER ──────────────────────────────────────────────────────── */
.lp-footer {
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 24px;
  padding: 24px 24px 48px;
  border-top: 1px solid var(--border);
  color: var(--soft);
  font-size: 13px;
}

.lp-footer-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 14px;
  font-weight: 700;
  color: var(--muted);
}

.lp-footer-brand img {
  border-radius: 8px;
  display: block;
}

.lp-footer nav {
  display: flex;
  justify-content: center;
  gap: 20px;
}

.lp-footer nav a:hover {
  color: var(--text);
}

.lp-footer p {
  justify-self: end;
  margin: 0;
  text-align: right;
}

/* ─── REDUCED MOTION ──────────────────────────────────────────────── */
@media (prefers-reduced-motion: reduce) {
  .lp *,
  .lp *::before,
  .lp *::after {
    animation-duration: 1ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 1ms !important;
    scroll-behavior: auto !important;
  }
}

/* ─── RESPONSIVE ──────────────────────────────────────────────────── */
@media (max-width: 1024px) {
  .lp-hero-inner {
    grid-template-columns: 1fr;
    gap: 56px;
  }

  .lp-hero-copy {
    max-width: 100%;
  }

  .lp-hero-product {
    display: flex;
    justify-content: center;
  }

  .lp-phone {
    width: min(100%, 380px);
  }

  .lp-bridge-inner {
    grid-template-columns: 1fr;
    gap: 48px;
  }

  .lp-resurface-inner {
    grid-template-columns: 1fr;
    gap: 56px;
  }

  .lp-resurface-copy {
    order: -1;
  }

  .lp-trio-grid {
    grid-template-columns: 1fr;
  }

  .lp-trio-divider {
    height: 1px;
    width: auto;
    margin: 16px 0;
  }

  .lp-privacy-panel {
    grid-template-columns: 1fr;
    gap: 48px;
  }
}

@media (max-width: 768px) {
  .lp-nav {
    top: 10px;
    width: min(calc(100% - 20px), 720px);
    height: 56px;
    padding: 0 10px 0 14px;
  }

  .lp-nav-links {
    display: none;
  }

  .lp-nav-signin {
    display: none;
  }

  .lp-hero {
    min-height: auto;
    padding: 100px 20px 72px;
  }

  .lp-hero h1 {
    font-size: clamp(40px, 11vw, 56px);
  }

  .lp-hero-ctas {
    flex-direction: column;
    align-items: stretch;
  }

  .lp-btn-primary,
  .lp-btn-ghost {
    justify-content: center;
    width: 100%;
  }

  .lp-badge-streak {
    left: 0;
    bottom: -24px;
  }

  .lp-badge-memory {
    right: 0;
    top: -24px;
  }

  .lp-bridge,
  .lp-resurface-section,
  .lp-trio,
  .lp-privacy,
  .lp-final {
    padding: 72px 20px;
  }

  .lp-trio-grid {
    padding: 32px 20px;
  }

  .lp-trio-item {
    padding: 0;
  }

  .lp-privacy-panel {
    padding: 28px 24px;
    border-radius: 28px;
  }

  .lp-final {
    padding-bottom: 100px;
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

@media (max-width: 480px) {
  .lp-hero h1 {
    font-size: clamp(34px, 10.5vw, 48px);
  }

  .lp-rs-card {
    max-width: 100%;
  }

  .lp-platform-strip {
    flex-direction: column;
    align-items: center;
  }

  .lp-final h2 {
    font-size: clamp(38px, 11vw, 56px);
  }
}
</style>
