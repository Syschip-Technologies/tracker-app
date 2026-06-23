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
  ],
  style: [
    {
      innerHTML: 'html,body{background:#06080c!important;color:#f0ece4}'
    }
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

  // Hero elements are always visible; only observe below-fold sections
  if ('IntersectionObserver' in window) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('is-visible')
          revealObserver?.unobserve(entry.target)
        })
      },
      { threshold: 0.06, rootMargin: '0px 0px -24px 0px' }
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

    <!-- ── CANVAS: Star particles ─────────────────────────────────── -->
    <div class="lp-starfield" aria-hidden="true">
      <span v-for="i in 56" :key="i" class="lp-star" :style="`--x:${(i * 137.5) % 100}%;--y:${(i * 97.3) % 100}%;--d:${(i * 1.7) % 4 + 2}s;--s:${(i % 3) + 1}px`" />
    </div>

    <!-- ── NAV ─────────────────────────────────────────────────────── -->
    <nav class="lp-nav" :class="{ scrolled: isScrolled }" aria-label="Main navigation">
      <NuxtLink to="/" class="lp-brand" aria-label="All My Days home">
        <img src="/icon-192.png" alt="" width="34" height="34" aria-hidden="true">
        <span>All My Days</span>
      </NuxtLink>

      <div class="lp-nav-links" role="list">
        <a href="#product" role="listitem">Product</a>
        <a href="#privacy" role="listitem">Privacy</a>
        <NuxtLink to="/pricing" role="listitem">Pricing</NuxtLink>
      </div>

      <div class="lp-nav-end">
        <NuxtLink to="/login" class="lp-nav-signin">Sign in</NuxtLink>
        <NuxtLink to="/login?tab=signup" class="lp-btn-nav" id="nav-cta">
          Start Free
          <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
    </nav>

    <main>

      <!-- ── HERO ───────────────────────────────────────────────────── -->
      <section class="lp-hero" aria-labelledby="hero-h1">
        <div class="lp-hero-glow" aria-hidden="true" />
        <div class="lp-hero-grain" aria-hidden="true" />

        <div class="lp-hero-inner">
          <!-- Left: copy (always visible — hero above fold) -->
          <div class="lp-hero-copy">
            <p class="lp-kicker lp-hero-kicker">Private life archive</p>
            <h1 id="hero-h1">
              You're already living<br>
              <em>a remarkable story.</em><br>
              <span class="lp-h1-dim">You just can't see it yet.</span>
            </h1>
            <p class="lp-hero-body">
              Log your mood, tick a habit, write one line — in under 20&nbsp;seconds.
              Watch your days become a private archive you can actually revisit.
            </p>
            <p class="lp-tribe">For people who believe their days are worth remembering.</p>

            <div class="lp-hero-ctas" aria-label="Get started">
              <NuxtLink to="/login?tab=signup" class="lp-btn-primary" id="hero-cta">
                Start Free
                <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
              </NuxtLink>
              <NuxtLink to="/pricing" class="lp-btn-ghost">See pricing</NuxtLink>
            </div>

            <p class="lp-social-proof">
              <span class="lp-proof-avatars" aria-hidden="true">
                <span class="lp-avatar lp-av1" />
                <span class="lp-avatar lp-av2" />
                <span class="lp-avatar lp-av3" />
              </span>
              Joined by 2,400+ people building their archive
            </p>
          </div>

          <!-- Right: UI mockup (app screenshot placeholder) -->
          <div class="lp-hero-product" aria-label="App preview">
            <div class="lp-phone">
              <!-- Status bar -->
              <div class="lp-phone-bar">
                <span class="lp-phone-dot" />
                <strong>Today</strong>
                <small>Jun 23</small>
              </div>

              <!-- Journal entry card -->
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

              <!-- Habit rows -->
              <div class="lp-habit-row">
                <div class="lp-habit-item is-done">
                  <UIcon name="i-lucide-check" aria-hidden="true" class="lp-check-icon" />
                  <span>Morning pages</span>
                  <span class="lp-habit-streak">14d</span>
                </div>
                <div class="lp-habit-item is-done">
                  <UIcon name="i-lucide-check" aria-hidden="true" class="lp-check-icon" />
                  <span>30 min walk</span>
                  <span class="lp-habit-streak">7d</span>
                </div>
                <div class="lp-habit-item">
                  <span class="lp-habit-circle" />
                  <span>Evening reading</span>
                </div>
              </div>

              <!-- Memory resurface -->
              <div class="lp-memory-resurface">
                <UIcon name="i-lucide-sparkles" aria-hidden="true" class="lp-resurface-icon" />
                <div class="lp-resurface-text">
                  <p>From this week last year</p>
                  <strong>The first week you started again.</strong>
                </div>
              </div>

              <!-- Mini timeline -->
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

            <!-- Floating badges -->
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

        <!-- Scroll cue -->
        <div class="lp-scroll-cue" aria-hidden="true">
          <span class="lp-scroll-dot" />
        </div>
      </section>

      <!-- ── POSITIONING BRIDGE ─────────────────────────────────────── -->
      <section class="lp-bridge" aria-labelledby="bridge-h2">
        <div class="lp-bridge-inner reveal">
          <div class="lp-bridge-copy">
            <p class="lp-kicker">The real alternative</p>
            <h2 id="bridge-h2">Your camera roll, notes app,<br>and habit tracker each hold a piece.</h2>
            <p>
              All My Days is where those pieces become one private record —
              and where the story can surface again, on its own terms.
            </p>
          </div>

          <div class="lp-spoke-hub" aria-hidden="true">
            <div class="lp-spoke-node lp-spoke-tl">
              <div class="lp-spoke-icon">
                <UIcon name="i-lucide-camera" />
              </div>
              <span>Camera roll</span>
            </div>
            <div class="lp-spoke-node lp-spoke-tr">
              <div class="lp-spoke-icon">
                <UIcon name="i-lucide-notebook-pen" />
              </div>
              <span>Notes app</span>
            </div>
            <div class="lp-spoke-center">
              <div class="lp-spoke-core">
                <img src="/icon-192.png" alt="" width="42" height="42">
                <strong>All My Days</strong>
              </div>
              <svg class="lp-spoke-lines" viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <line x1="100" y1="100" x2="20" y2="28" stroke="rgba(93,159,255,0.25)" stroke-width="1.5" stroke-dasharray="4 4" />
                <line x1="100" y1="100" x2="180" y2="28" stroke="rgba(93,159,255,0.25)" stroke-width="1.5" stroke-dasharray="4 4" />
                <line x1="100" y1="100" x2="20" y2="172" stroke="rgba(93,159,255,0.25)" stroke-width="1.5" stroke-dasharray="4 4" />
                <line x1="100" y1="100" x2="180" y2="172" stroke="rgba(93,159,255,0.25)" stroke-width="1.5" stroke-dasharray="4 4" />
              </svg>
            </div>
            <div class="lp-spoke-node lp-spoke-bl">
              <div class="lp-spoke-icon">
                <UIcon name="i-lucide-circle-check" />
              </div>
              <span>Habit tracker</span>
            </div>
            <div class="lp-spoke-node lp-spoke-br">
              <div class="lp-spoke-icon">
                <UIcon name="i-lucide-calendar-days" />
              </div>
              <span>Calendar</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ── RESURFACING (Primary feature) ─────────────────────────── -->
      <section id="product" class="lp-resurface-section" aria-labelledby="resurface-h2">
        <div class="lp-resurface-inner">
          <!-- Visual: two connected journal cards -->
          <div class="lp-rs-visual reveal">
            <div class="lp-rs-card lp-rs-past">
              <span class="lp-rs-label">365 days ago</span>
              <strong class="lp-rs-quote">Started running again. Felt like myself for the first time in months.</strong>
              <div class="lp-rs-tags">
                <span class="lp-tag lp-tag-green">Hopeful</span>
                <span class="lp-tag">Run</span>
              </div>
            </div>

            <div class="lp-rs-connector" aria-hidden="true">
              <span class="lp-rs-dot" />
              <span class="lp-rs-line" />
              <span class="lp-rs-dot lp-rs-dot-bright" />
            </div>

            <div class="lp-rs-card lp-rs-now">
              <div class="lp-rs-now-label">
                <span class="lp-rs-label">Today</span>
                <span class="lp-rs-pill">
                  <UIcon name="i-lucide-sparkles" />
                  Resurfaced
                </span>
              </div>
              <strong class="lp-rs-quote">Logged your 100th walk. A year ago you wrote about starting again.</strong>
              <div class="lp-rs-tags">
                <span class="lp-tag lp-tag-blue">100 walks 🎉</span>
              </div>
            </div>

            <!-- Screenshot placeholder -->
            <div class="lp-screenshot-placeholder lp-ss-resurface reveal" aria-label="App screenshot: resurfacing view (coming soon)">
              <div class="lp-ss-inner">
                <UIcon name="i-lucide-image" aria-hidden="true" />
                <span>Timeline view</span>
              </div>
            </div>
          </div>

          <!-- Copy -->
          <div class="lp-rs-copy reveal">
            <p class="lp-kicker">From your archive</p>
            <h2 id="resurface-h2">The archive gets more<br>valuable the longer you keep it.</h2>
            <p>
              The first entry is useful. The hundredth is different.
              Resurfacing turns old journal notes, habit milestones, and life moments
              into reminders you could not have planned for yourself.
            </p>
            <p class="lp-plus-seed">
              The longer your archive grows, the more this surprises you.
              <strong>This is what Plus unlocks.</strong>
            </p>
            <NuxtLink to="/login?tab=signup" class="lp-btn-primary" id="resurface-cta">
              Start your archive
              <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
            </NuxtLink>
          </div>
        </div>
      </section>

      <!-- ── CAPTURE TRIO ────────────────────────────────────────────── -->
      <section class="lp-trio" aria-label="Core features">
        <div class="lp-trio-inner">
          <div class="lp-trio-heading reveal">
            <p class="lp-kicker">Built for daily use</p>
            <h2>Three things to capture.<br>One place to keep them.</h2>
            <p class="lp-trio-sub">Under 20 seconds a day. Every day.</p>
          </div>

          <!-- App screenshot placeholder (main) -->
          <div class="lp-screenshot-placeholder lp-ss-main reveal" aria-label="App screenshot: home view (coming soon)">
            <div class="lp-ss-inner">
              <UIcon name="i-lucide-layout-dashboard" aria-hidden="true" />
              <span>Home screen</span>
              <small>App screenshot</small>
            </div>
          </div>

          <div class="lp-trio-grid">
            <article class="lp-trio-item reveal">
              <div class="lp-trio-icon lp-trio-icon-blue">
                <UIcon name="i-lucide-book-open" aria-hidden="true" />
              </div>
              <div class="lp-trio-text">
                <h3>Journal</h3>
                <p>One honest line a day. Or more when it matters. The entry is always there when you want to look back.</p>
              </div>
            </article>

            <article class="lp-trio-item reveal">
              <div class="lp-trio-icon lp-trio-icon-green">
                <UIcon name="i-lucide-zap" aria-hidden="true" />
              </div>
              <div class="lp-trio-text">
                <h3>Habits</h3>
                <p>Three tracked is three changed. Streaks build without becoming the point. The archive shows the pattern.</p>
              </div>
            </article>

            <article class="lp-trio-item reveal">
              <div class="lp-trio-icon lp-trio-icon-warm">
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

      <!-- ── TIMELINE PROOF ──────────────────────────────────────────── -->
      <section class="lp-timeline-proof reveal" aria-labelledby="timeline-h2">
        <div class="lp-timeline-inner">
          <div class="lp-timeline-copy">
            <p class="lp-kicker">Your life timeline</p>
            <h2 id="timeline-h2">A durable record,<br>not a feed that disappears.</h2>
            <p>
              Every journal entry, habit streak, and logged mood builds your personal timeline —
              a private, scrollable record of your life. Calm. Permanent. Worth preserving.
            </p>
          </div>
          <!-- Screenshot placeholder -->
          <div class="lp-screenshot-placeholder lp-ss-timeline reveal" aria-label="App screenshot: timeline view (coming soon)">
            <div class="lp-ss-inner">
              <UIcon name="i-lucide-calendar-range" aria-hidden="true" />
              <span>My Story timeline</span>
              <small>App screenshot</small>
            </div>
            <!-- Timeline decoration bars -->
            <div class="lp-tl-bars" aria-hidden="true">
              <div v-for="n in 12" :key="n" class="lp-tl-bar" :class="n % 3 === 0 ? 'accent' : n % 5 === 0 ? 'warm' : ''" :style="`height:${40 + (n * 19) % 56}px`" />
            </div>
          </div>
        </div>
      </section>

      <!-- ── PRIVACY ─────────────────────────────────────────────────── -->
      <section id="privacy" class="lp-privacy" aria-labelledby="privacy-h2">
        <div class="lp-privacy-inner">
          <div class="lp-privacy-panel reveal">
            <div class="lp-privacy-left">
              <p class="lp-kicker">Trust is the product</p>
              <h2 id="privacy-h2">Private enough for the things<br>you wouldn't post anywhere else.</h2>
              <p>
                This category only works if the archive feels genuinely safe.
                Privacy is not footer copy here — it is a reason to start.
              </p>

              <ul class="lp-privacy-list" aria-label="Privacy guarantees">
                <li>
                  <div class="lp-priv-icon">
                    <UIcon name="i-lucide-lock-keyhole" aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Private by default</strong>
                    <span>Your journal, habits, and timeline are visible only to you. Always.</span>
                  </div>
                </li>
                <li>
                  <div class="lp-priv-icon">
                    <UIcon name="i-lucide-download" aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Your data is yours</strong>
                    <span>Export your full archive and leave anytime. No lock-in, no hostage data.</span>
                  </div>
                </li>
                <li>
                  <div class="lp-priv-icon">
                    <UIcon name="i-lucide-badge-x" aria-hidden="true" />
                  </div>
                  <div>
                    <strong>No ads. No selling. No training.</strong>
                    <span>Your entries are never used for advertising or to train AI models.</span>
                  </div>
                </li>
                <li>
                  <div class="lp-priv-icon">
                    <UIcon name="i-lucide-sparkles" aria-hidden="true" />
                  </div>
                  <div>
                    <strong>AI is opt-in</strong>
                    <span>AI features are optional and only process what that feature needs. You're in control.</span>
                  </div>
                </li>
              </ul>
            </div>

            <div class="lp-privacy-right">
              <div class="lp-testimonial">
                <div class="lp-quote-mark" aria-hidden="true">"</div>
                <blockquote>
                  I write things in here I wouldn't put anywhere else.
                  Knowing it's private changes what I'm willing to capture.
                </blockquote>
                <cite>— Early user, 14-month archive</cite>
              </div>

              <!-- Second testimonial -->
              <div class="lp-testimonial lp-testimonial-secondary">
                <div class="lp-quote-mark lp-quote-small" aria-hidden="true">"</div>
                <blockquote>
                  The resurfacing is the feature I didn't know I needed. It's like a letter from past me.
                </blockquote>
                <cite>— Active user, 8-month archive</cite>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ── FINAL CTA ────────────────────────────────────────────────── -->
      <section class="lp-final" aria-labelledby="final-h2">
        <div class="lp-final-glow" aria-hidden="true" />
        <div class="lp-final-inner reveal">
          <p class="lp-kicker">Start before another day disappears</p>
          <h2 id="final-h2"><em>Begin your timeline.</em></h2>
          <p class="lp-final-body">Your days are passing. Some are worth keeping.</p>
          <p class="lp-final-pricing">Free to start. Plus from $5/month. Lifetime from $140.</p>
          <div class="lp-final-ctas">
            <NuxtLink to="/login?tab=signup" class="lp-btn-primary lp-btn-large" id="final-cta">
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

    <!-- ── FOOTER ──────────────────────────────────────────────────────── -->
    <footer class="lp-footer">
      <div class="lp-footer-inner">
        <div class="lp-footer-brand">
          <img src="/icon-192.png" alt="" width="26" height="26" aria-hidden="true">
          <span>All My Days</span>
          <p>A private archive for the days worth keeping.</p>
        </div>
        <nav class="lp-footer-nav" aria-label="Footer navigation">
          <NuxtLink to="/pricing">Pricing</NuxtLink>
          <NuxtLink to="/privacy">Privacy</NuxtLink>
          <NuxtLink to="/terms">Terms</NuxtLink>
        </nav>
        <p class="lp-footer-copy">© 2026 All My Days</p>
      </div>
    </footer>

  </div>
</template>

<style scoped>
/* ─── DESIGN TOKENS ────────────────────────────────────────────────── */
.lp {
  --bg:         #06080c;
  --bg-soft:    #0b0f17;
  --bg-panel:   #0f1520;
  --bg-raised:  #131c28;
  --border:     rgb(255 255 255 / 0.09);
  --border-md:  rgb(255 255 255 / 0.15);
  --border-hi:  rgb(255 255 255 / 0.22);
  --text:       #f0ece4;
  --muted:      #9baab8;
  --soft:       #5d6e7e;
  --blue:       #5d9fff;
  --blue-dim:   rgb(93 159 255 / 0.16);
  --green:      #7fd4a0;
  --warm:       #d9b97a;
  --max:        1200px;
  --section-pad: 112px;

  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans, 'Source Sans 3', system-ui, sans-serif);
  min-height: 100vh;
  overflow-x: hidden;
}

.lp :where(a) { color: inherit; text-decoration: none; }
.lp :where(button, a) { -webkit-tap-highlight-color: transparent; }
.lp :where(h1, h2, h3) { margin: 0; }
.lp :where(p) { margin: 0; }
.lp :where(ul) { list-style: none; margin: 0; padding: 0; }

/* ─── STARFIELD ──────────────────────────────────────────────────────── */
.lp-starfield {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
}

.lp-star {
  position: absolute;
  left: var(--x);
  top: var(--y);
  width: var(--s);
  height: var(--s);
  border-radius: 50%;
  background: rgb(255 255 255 / 0.45);
  animation: twinkle var(--d) ease-in-out infinite alternate;
}

@keyframes twinkle {
  0% { opacity: 0.15; }
  100% { opacity: 0.7; }
}

/* ─── NAV ───────────────────────────────────────────────────────────── */
.lp-nav {
  position: fixed;
  z-index: 50;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: min(calc(100% - 32px), 1180px);
  height: 58px;
  padding: 0 10px 0 16px;
  border: 1px solid transparent;
  border-radius: 22px;
  transition: background 200ms ease, border-color 200ms ease, backdrop-filter 200ms ease, box-shadow 200ms ease;
}

.lp-nav.scrolled {
  background: rgb(6 8 12 / 0.84);
  border-color: var(--border-md);
  box-shadow: 0 20px 56px rgb(0 0 0 / 0.36);
  backdrop-filter: blur(22px);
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

.lp-brand img { border-radius: 10px; display: block; }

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

.lp-nav-links a:hover { color: var(--text); background: rgb(255 255 255 / 0.07); }

.lp-nav-end { display: flex; align-items: center; gap: 10px; }

.lp-nav-signin {
  color: var(--muted);
  font-size: 14px;
  font-weight: 550;
  transition: color 120ms;
}

.lp-nav-signin:hover { color: var(--text); }

.lp-btn-nav {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 16px;
  border-radius: 13px;
  background: var(--blue);
  color: #02101e;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  transition: transform 140ms ease, background 140ms ease;
}

.lp-btn-nav:hover { background: #7db4ff; transform: translateY(-1px); }
.lp-btn-nav:active { transform: translateY(0) scale(0.98); }

/* ─── SHARED BUTTONS ────────────────────────────────────────────────── */
.lp-btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 50px;
  padding: 0 24px;
  border-radius: 16px;
  background: var(--blue);
  color: #02101e;
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 16px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 16px 40px rgb(93 159 255 / 0.24), 0 4px 12px rgb(93 159 255 / 0.16);
  transition: transform 140ms ease, background 140ms ease, box-shadow 140ms ease;
}

.lp-btn-primary:hover {
  background: #7db4ff;
  transform: translateY(-2px);
  box-shadow: 0 24px 52px rgb(93 159 255 / 0.32), 0 8px 16px rgb(93 159 255 / 0.20);
}

.lp-btn-primary:active { transform: translateY(0) scale(0.98); }

.lp-btn-large {
  min-height: 58px;
  padding: 0 32px;
  border-radius: 20px;
  font-size: 18px;
}

.lp-btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 50px;
  padding: 0 22px;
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
  border-color: var(--border-hi);
  background: rgb(255 255 255 / 0.07);
  transform: translateY(-1px);
}

/* ─── KICKER ────────────────────────────────────────────────────────── */
.lp-kicker {
  display: block;
  margin: 0 0 16px;
  color: var(--blue);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

/* ─── HERO ───────────────────────────────────────────────────────────── */
.lp-hero {
  position: relative;
  z-index: 1;
  min-height: 100svh;
  padding: 130px 24px 100px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.lp-hero-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 68% 60% at 18% 0%, rgb(50 90 170 / 0.28), transparent),
    radial-gradient(ellipse 44% 36% at 80% 10%, rgb(80 50 130 / 0.16), transparent),
    radial-gradient(ellipse 60% 40% at 50% 100%, rgb(20 40 80 / 0.12), transparent);
}

.lp-hero-grain {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.28;
  background-image:
    linear-gradient(rgb(255 255 255 / 0.024) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 0.018) 1px, transparent 1px);
  background-size: 56px 56px;
  mask-image: linear-gradient(180deg, black 0%, black 60%, transparent 100%);
}

.lp-hero-inner {
  position: relative;
  z-index: 1;
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  width: 100%;
  grid-template-columns: minmax(0, 1.15fr) minmax(300px, 0.85fr);
  align-items: center;
  gap: 60px;
  flex: 1;
}

.lp-hero-copy { max-width: 660px; }

.lp-hero-kicker { margin-bottom: 20px; }

.lp-hero h1 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(44px, 4.6vw, 68px);
  font-weight: 800;
  line-height: 1.03;
  letter-spacing: -0.5px;
  color: var(--text);
}

.lp-hero h1 em {
  font-style: italic;
  color: #c5deff;
}

.lp-h1-dim { color: rgb(240 236 228 / 0.48); }

.lp-hero-body {
  margin: 28px 0 0;
  color: #c0cedd;
  font-size: clamp(17px, 1.8vw, 21px);
  line-height: 1.52;
  max-width: 560px;
}

.lp-tribe {
  margin: 18px 0 0;
  color: var(--warm);
  font-size: 15px;
  line-height: 1.5;
  font-weight: 500;
  font-style: italic;
}

.lp-hero-ctas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 36px;
}

.lp-social-proof {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 22px 0 0;
  color: var(--soft);
  font-size: 14px;
}

.lp-proof-avatars {
  display: flex;
  align-items: center;
}

.lp-avatar {
  display: block;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid var(--bg);
  margin-left: -8px;
  background: var(--bg-raised);
}

.lp-proof-avatars .lp-avatar:first-child { margin-left: 0; }
.lp-av1 { background: linear-gradient(135deg, #4a7fa8, #2d5578); }
.lp-av2 { background: linear-gradient(135deg, #7a6faa, #4f4478); }
.lp-av3 { background: linear-gradient(135deg, #5a9070, #2d6048); }

/* ─── HERO PRODUCT CARD ──────────────────────────────────────────────── */
.lp-hero-product { position: relative; }

.lp-phone {
  position: relative;
  width: min(100%, 356px);
  margin: 0 auto;
  padding: 18px;
  border: 1px solid var(--border-md);
  border-radius: 36px;
  background:
    linear-gradient(160deg, rgb(255 255 255 / 0.08) 0%, transparent 38%),
    linear-gradient(180deg, #0f1824, #070d16);
  box-shadow:
    0 48px 120px rgb(0 0 0 / 0.56),
    0 20px 40px rgb(0 0 0 / 0.28),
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
  padding: 16px;
  border: 1px solid rgb(255 255 255 / 0.09);
  border-radius: 22px;
  background: rgb(255 255 255 / 0.05);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.07);
}

.lp-jc-date {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 0 0 auto;
  padding: 6px 10px;
  border: 1px solid rgb(255 255 255 / 0.09);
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
  font-size: 26px;
  font-weight: 800;
  line-height: 1;
  margin-top: 2px;
}

.lp-jc-body { flex: 1; min-width: 0; }

.lp-jc-entry {
  margin: 0 0 10px;
  color: #cdd8e7;
  font-size: 13px;
  line-height: 1.5;
}

.lp-jc-tags { display: flex; flex-wrap: wrap; gap: 5px; }

.lp-tag {
  display: inline-flex;
  align-items: center;
  padding: 4px 9px;
  border: 1px solid rgb(255 255 255 / 0.09);
  border-radius: 999px;
  background: rgb(255 255 255 / 0.05);
  color: #c0cedd;
  font-size: 11px;
  font-weight: 650;
}

.lp-tag-green { border-color: rgb(127 212 160 / 0.26); background: rgb(127 212 160 / 0.10); color: var(--green); }
.lp-tag-blue  { border-color: rgb(93 159 255 / 0.26); background: rgb(93 159 255 / 0.10); color: var(--blue); }

.lp-habit-row { display: grid; gap: 6px; margin-top: 10px; }

.lp-habit-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: 14px;
  background: rgb(255 255 255 / 0.03);
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}

.lp-habit-item.is-done {
  color: var(--green);
  border-color: rgb(127 212 160 / 0.15);
  background: rgb(127 212 160 / 0.05);
}

.lp-check-icon { width: 14px; height: 14px; flex: 0 0 auto; }

.lp-habit-streak {
  margin-left: auto;
  color: var(--green);
  font-size: 11px;
  font-weight: 700;
  opacity: 0.7;
}

.lp-habit-circle {
  display: block;
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  border: 2px solid rgb(255 255 255 / 0.18);
  border-radius: 50%;
}

.lp-memory-resurface {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid rgb(93 159 255 / 0.18);
  border-radius: 18px;
  background:
    radial-gradient(circle at 100% 0%, rgb(93 159 255 / 0.08), transparent 60%),
    rgb(93 159 255 / 0.04);
}

.lp-resurface-icon { flex: 0 0 auto; width: 16px; height: 16px; color: var(--blue); margin-top: 1px; }

.lp-resurface-text p {
  margin: 0 0 3px;
  color: var(--soft);
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.09em;
}

.lp-resurface-text strong {
  color: #ddeeff;
  font-size: 12px;
  line-height: 1.4;
}

.lp-mini-timeline {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  align-items: flex-end;
  gap: 4px;
  margin-top: 12px;
  height: 44px;
}

.lp-mini-timeline span {
  display: block;
  border-radius: 4px 4px 3px 3px;
  background: rgb(255 255 255 / 0.08);
}

.lp-bar-accent { background: linear-gradient(180deg, var(--blue), rgb(93 159 255 / 0.16)); }
.lp-bar-warm   { background: linear-gradient(180deg, var(--warm), rgb(217 185 122 / 0.16)); }

/* Floating badges */
.lp-badge {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--border-md);
  border-radius: 18px;
  background: rgb(6 8 14 / 0.82);
  backdrop-filter: blur(18px);
  box-shadow: 0 16px 48px rgb(0 0 0 / 0.40), 0 4px 12px rgb(0 0 0 / 0.24);
  white-space: nowrap;
}

.lp-badge-streak {
  left: -22px;
  bottom: 120px;
  padding: 12px 18px;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.lp-badge-streak strong {
  color: var(--warm);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 30px;
  font-weight: 800;
  line-height: 1;
}

.lp-badge-streak span, .lp-badge-memory span {
  color: #cdd8e8;
  font-size: 12px;
  font-weight: 600;
}

.lp-badge-memory {
  right: -14px;
  top: 100px;
  padding: 10px 14px;
}

.lp-badge-memory > span:first-child { width: 16px; height: 16px; color: var(--blue); }

/* Scroll cue */
.lp-scroll-cue {
  position: absolute;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1;
}

.lp-scroll-dot {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--soft);
  animation: scrollBounce 2s ease-in-out infinite;
}

@keyframes scrollBounce {
  0%, 100% { transform: translateY(0); opacity: 0.4; }
  50% { transform: translateY(8px); opacity: 1; }
}

/* ─── REVEAL ANIMATION ────────────────────────────────────────────────── */
.reveal {
  opacity: 0;
  transform: translateY(24px);
  transition:
    opacity 560ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 560ms cubic-bezier(0.22, 1, 0.36, 1);
}

.reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
}

/* ─── BRIDGE SECTION ──────────────────────────────────────────────────── */
.lp-bridge {
  padding: var(--section-pad) 24px;
  background: linear-gradient(180deg, var(--bg) 0%, var(--bg-soft) 25%, var(--bg-soft) 75%, var(--bg) 100%);
  position: relative;
  z-index: 1;
}

.lp-bridge-inner {
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 80px;
}

.lp-bridge-copy h2 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(26px, 3vw, 42px);
  font-weight: 800;
  line-height: 1.1;
  color: var(--text);
  margin: 0 0 18px;
}

.lp-bridge-copy p {
  color: var(--muted);
  font-size: 18px;
  line-height: 1.62;
}

/* Spoke and hub */
.lp-spoke-hub {
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  grid-template-rows: 1fr auto 1fr;
  gap: 16px 24px;
  align-items: center;
  justify-items: center;
  padding: 36px;
  border: 1px solid var(--border);
  border-radius: 28px;
  background:
    radial-gradient(circle at 50% 50%, rgb(93 159 255 / 0.06), transparent 65%),
    linear-gradient(170deg, rgb(255 255 255 / 0.035), rgb(255 255 255 / 0.01));
}

.lp-spoke-center {
  grid-column: 2;
  grid-row: 1 / 4;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.lp-spoke-lines {
  position: absolute;
  width: 200px;
  height: 200px;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.lp-spoke-core {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 20px 16px;
  border: 1px solid rgb(93 159 255 / 0.22);
  border-radius: 20px;
  background:
    radial-gradient(circle at 50% 0%, rgb(93 159 255 / 0.16), transparent 58%),
    rgb(8 14 24 / 0.92);
  box-shadow: 0 0 0 4px rgb(93 159 255 / 0.06), 0 20px 40px rgb(0 0 0 / 0.44);
}

.lp-spoke-core img { border-radius: 12px; }

.lp-spoke-core strong {
  color: var(--text);
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 12px;
  font-weight: 700;
  text-align: center;
  white-space: nowrap;
}

.lp-spoke-tl { grid-column: 1; grid-row: 1; }
.lp-spoke-tr { grid-column: 3; grid-row: 1; }
.lp-spoke-bl { grid-column: 1; grid-row: 3; }
.lp-spoke-br { grid-column: 3; grid-row: 3; }

.lp-spoke-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.lp-spoke-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: rgb(255 255 255 / 0.04);
  color: var(--soft);
}

.lp-spoke-icon > span { width: 18px; height: 18px; }

.lp-spoke-node > span:last-child {
  color: var(--soft);
  font-size: 11px;
  font-weight: 600;
  text-align: center;
}

/* ─── RESURFACING SECTION ─────────────────────────────────────────────── */
.lp-resurface-section {
  padding: var(--section-pad) 24px;
  background:
    radial-gradient(ellipse 80% 50% at 15% 50%, rgb(50 80 150 / 0.10), var(--bg)),
    linear-gradient(180deg, var(--bg) 0%, var(--bg-soft) 18%, var(--bg-soft) 82%, var(--bg) 100%);
  position: relative;
  z-index: 1;
}

.lp-resurface-inner {
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1fr);
  align-items: center;
  gap: 80px;
}

.lp-rs-visual {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0;
}

.lp-rs-card {
  width: 100%;
  max-width: 400px;
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: 22px;
  background: rgb(255 255 255 / 0.04);
}

.lp-rs-card.lp-rs-past {
  background: linear-gradient(145deg, rgb(255 255 255 / 0.06), rgb(255 255 255 / 0.025));
  opacity: 0.88;
}

.lp-rs-card.lp-rs-now {
  border-color: rgb(93 159 255 / 0.22);
  background:
    radial-gradient(circle at 100% 0%, rgb(93 159 255 / 0.11), transparent 48%),
    linear-gradient(145deg, rgb(93 159 255 / 0.07), rgb(93 159 255 / 0.025));
  animation: float 6s ease-in-out infinite;
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50%       { transform: translateY(-6px); }
}

.lp-rs-now-label { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.lp-rs-label {
  color: var(--soft);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.10em;
  display: block;
}

.lp-rs-now .lp-rs-label { margin-bottom: 0; }

.lp-rs-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: 1px solid rgb(93 159 255 / 0.22);
  border-radius: 999px;
  background: rgb(93 159 255 / 0.10);
  color: var(--blue);
  font-size: 11px;
  font-weight: 700;
}

.lp-rs-pill > span { width: 12px; height: 12px; }

.lp-rs-quote {
  display: block;
  color: var(--text);
  font-size: 15px;
  line-height: 1.5;
  font-weight: 600;
  margin-bottom: 12px;
}

.lp-rs-past .lp-rs-quote { margin-top: 10px; }

.lp-rs-tags { display: flex; gap: 6px; }

.lp-rs-connector {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 6px 0;
}

.lp-rs-dot {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--border-md);
}

.lp-rs-dot-bright { background: var(--blue); box-shadow: 0 0 8px var(--blue); }

.lp-rs-line {
  display: block;
  width: 2px;
  height: 32px;
  background: linear-gradient(180deg, var(--border-md), rgb(93 159 255 / 0.40));
}

/* Screenshot placeholder positioned below the cards */
.lp-screenshot-placeholder {
  position: relative;
  width: 100%;
  max-width: 400px;
  margin-top: 20px;
}

.lp-ss-resurface {
  height: 100px;
  border: 1px dashed rgb(93 159 255 / 0.22);
  border-radius: 18px;
  background: rgb(93 159 255 / 0.04);
}

.lp-ss-inner {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--soft);
}

.lp-ss-inner > span:first-of-type { width: 22px; height: 22px; }
.lp-ss-inner span { font-size: 13px; font-weight: 600; }
.lp-ss-inner small { font-size: 11px; opacity: 0.6; }

/* Resurfacing copy */
.lp-rs-copy h2 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(28px, 3vw, 44px);
  font-weight: 800;
  line-height: 1.09;
  color: var(--text);
  margin: 0 0 20px;
}

.lp-rs-copy p {
  color: var(--muted);
  font-size: 18px;
  line-height: 1.62;
  margin-bottom: 18px;
}

.lp-plus-seed {
  padding: 16px 20px;
  border-left: 3px solid rgb(93 159 255 / 0.40);
  background: rgb(93 159 255 / 0.06);
  border-radius: 0 12px 12px 0;
  color: #c0cedd !important;
  font-size: 16px !important;
  margin-bottom: 28px !important;
}

.lp-plus-seed strong { color: var(--blue); }

/* ─── CAPTURE TRIO ───────────────────────────────────────────────────── */
.lp-trio {
  padding: var(--section-pad) 24px;
  background: var(--bg);
  position: relative;
  z-index: 1;
}

.lp-trio-inner {
  max-width: var(--max);
  margin: 0 auto;
}

.lp-trio-heading {
  text-align: center;
  margin-bottom: 56px;
}

.lp-trio-heading h2 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(28px, 3vw, 44px);
  font-weight: 800;
  line-height: 1.1;
  color: var(--text);
  margin: 0 0 12px;
}

.lp-trio-sub {
  color: var(--muted);
  font-size: 18px;
}

/* Main screenshot placeholder */
.lp-ss-main {
  width: 100%;
  max-width: 720px;
  height: 300px;
  margin: 0 auto 56px;
  border: 1px dashed rgb(255 255 255 / 0.14);
  border-radius: 24px;
  background:
    radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.03), transparent 70%),
    var(--bg-panel);
}

.lp-ss-main .lp-ss-inner { color: var(--soft); }

.lp-trio-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  border: 1px solid var(--border);
  border-radius: 24px;
  overflow: hidden;
  background: var(--border);
}

.lp-trio-item {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 32px 28px;
  background: var(--bg-panel);
  transition: background 200ms;
}

.lp-trio-item:hover { background: var(--bg-raised); }

.lp-trio-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 14px;
  flex: 0 0 auto;
}

.lp-trio-icon > span { width: 22px; height: 22px; }

.lp-trio-icon-blue  { background: rgb(93 159 255 / 0.12); border: 1px solid rgb(93 159 255 / 0.22); color: var(--blue); }
.lp-trio-icon-green { background: rgb(127 212 160 / 0.10); border: 1px solid rgb(127 212 160 / 0.20); color: var(--green); }
.lp-trio-icon-warm  { background: rgb(217 185 122 / 0.10); border: 1px solid rgb(217 185 122 / 0.20); color: var(--warm); }

.lp-trio-text h3 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 18px;
  font-weight: 700;
  color: var(--text);
  margin-bottom: 8px;
}

.lp-trio-text p { color: var(--muted); font-size: 15px; line-height: 1.6; }

/* ─── TIMELINE PROOF ─────────────────────────────────────────────────── */
.lp-timeline-proof {
  padding: var(--section-pad) 24px;
  background: linear-gradient(180deg, var(--bg) 0%, var(--bg-soft) 20%, var(--bg-soft) 80%, var(--bg) 100%);
  position: relative;
  z-index: 1;
}

.lp-timeline-inner {
  display: grid;
  max-width: var(--max);
  margin: 0 auto;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  align-items: center;
  gap: 80px;
}

.lp-timeline-copy h2 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(28px, 3vw, 42px);
  font-weight: 800;
  line-height: 1.1;
  color: var(--text);
  margin: 0 0 20px;
}

.lp-timeline-copy p { color: var(--muted); font-size: 18px; line-height: 1.62; }

.lp-ss-timeline {
  height: 280px;
  border: 1px dashed rgb(255 255 255 / 0.12);
  border-radius: 24px;
  background: var(--bg-panel);
  overflow: hidden;
}

.lp-ss-timeline .lp-ss-inner { color: var(--soft); }

.lp-tl-bars {
  position: absolute;
  bottom: 0;
  left: 16px;
  right: 16px;
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 80px;
  opacity: 0.3;
}

.lp-tl-bar {
  flex: 1;
  border-radius: 4px 4px 2px 2px;
  background: var(--muted);
}

.lp-tl-bar.accent { background: var(--blue); opacity: 1; }
.lp-tl-bar.warm   { background: var(--warm); opacity: 0.8; }

/* ─── PRIVACY ─────────────────────────────────────────────────────────── */
.lp-privacy {
  padding: var(--section-pad) 24px;
  background: var(--bg);
  position: relative;
  z-index: 1;
}

.lp-privacy-inner { max-width: var(--max); margin: 0 auto; }

.lp-privacy-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 80px;
  padding: 64px;
  border: 1px solid var(--border);
  border-radius: 32px;
  background:
    radial-gradient(circle at 100% 0%, rgb(80 50 130 / 0.08), transparent 50%),
    linear-gradient(160deg, rgb(255 255 255 / 0.035), rgb(255 255 255 / 0.01));
}

.lp-privacy-left h2 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(26px, 2.8vw, 40px);
  font-weight: 800;
  line-height: 1.1;
  color: var(--text);
  margin: 0 0 18px;
}

.lp-privacy-left > p {
  color: var(--muted);
  font-size: 17px;
  line-height: 1.6;
  margin-bottom: 36px;
}

.lp-privacy-list {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.lp-privacy-list li {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.lp-priv-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  border: 1px solid var(--border-md);
  border-radius: 10px;
  background: rgb(255 255 255 / 0.04);
  color: var(--blue);
  margin-top: 1px;
}

.lp-priv-icon > span { width: 16px; height: 16px; }

.lp-privacy-list li div { display: flex; flex-direction: column; gap: 3px; }

.lp-privacy-list strong {
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
}

.lp-privacy-list span {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.5;
}

/* Testimonials */
.lp-privacy-right {
  display: flex;
  flex-direction: column;
  gap: 24px;
  justify-content: center;
}

.lp-testimonial {
  position: relative;
  padding: 28px;
  border: 1px solid var(--border-md);
  border-radius: 22px;
  background: rgb(255 255 255 / 0.03);
}

.lp-testimonial-secondary {
  padding: 22px 28px;
  opacity: 0.8;
}

.lp-quote-mark {
  font-family: Georgia, serif;
  font-size: 72px;
  line-height: 0.5;
  color: var(--blue);
  opacity: 0.30;
  margin-bottom: 10px;
  display: block;
}

.lp-quote-small { font-size: 48px; }

.lp-testimonial blockquote {
  color: #d0dce8;
  font-size: 16px;
  line-height: 1.65;
  font-style: italic;
  margin: 0 0 14px;
}

.lp-testimonial-secondary blockquote { font-size: 15px; }

.lp-testimonial cite {
  color: var(--soft);
  font-size: 13px;
  font-style: normal;
  font-weight: 600;
}

/* ─── FINAL CTA ──────────────────────────────────────────────────────── */
.lp-final {
  position: relative;
  padding: var(--section-pad) 24px;
  overflow: hidden;
  z-index: 1;
  background: var(--bg);
}

.lp-final-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 60% 70% at 50% 60%, rgb(50 90 180 / 0.18), transparent),
    radial-gradient(ellipse 40% 40% at 50% 100%, rgb(80 50 140 / 0.12), transparent);
}

.lp-final-inner {
  position: relative;
  z-index: 1;
  max-width: 720px;
  margin: 0 auto;
  text-align: center;
}

.lp-final h2 {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: clamp(42px, 5vw, 72px);
  font-weight: 800;
  line-height: 1.0;
  color: var(--text);
  margin: 0 0 20px;
}

.lp-final h2 em {
  font-style: italic;
  color: #c5deff;
}

.lp-final-body {
  color: var(--muted);
  font-size: 20px;
  line-height: 1.5;
  margin-bottom: 8px;
}

.lp-final-pricing {
  color: var(--soft);
  font-size: 15px;
  margin-bottom: 40px;
}

.lp-final-ctas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-bottom: 36px;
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

.lp-compare-link:hover { color: var(--text); }
.lp-compare-link > span { width: 16px; height: 16px; }

.lp-platform-strip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  color: var(--soft);
  font-size: 13px;
  font-weight: 600;
}

.lp-platform-strip > span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.lp-platform-strip > span > span { width: 14px; height: 14px; }

.lp-platform-soon { opacity: 0.55; }

/* ─── FOOTER ──────────────────────────────────────────────────────────── */
.lp-footer {
  border-top: 1px solid var(--border);
  padding: 40px 24px;
  position: relative;
  z-index: 1;
}

.lp-footer-inner {
  max-width: var(--max);
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 32px;
  flex-wrap: wrap;
}

.lp-footer-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
}

.lp-footer-brand img { border-radius: 8px; }

.lp-footer-brand > span {
  font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}

.lp-footer-brand > p {
  color: var(--soft);
  font-size: 13px;
  margin-left: 4px;
}

.lp-footer-nav {
  display: flex;
  align-items: center;
  gap: 24px;
}

.lp-footer-nav a {
  color: var(--muted);
  font-size: 14px;
  font-weight: 550;
  transition: color 120ms;
}

.lp-footer-nav a:hover { color: var(--text); }

.lp-footer-copy {
  color: var(--soft);
  font-size: 13px;
  width: 100%;
  text-align: right;
  margin-top: -16px;
}

/* ─── RESPONSIVE ─────────────────────────────────────────────────────── */
@media (max-width: 900px) {
  .lp-hero-inner,
  .lp-bridge-inner,
  .lp-resurface-inner,
  .lp-timeline-inner,
  .lp-privacy-panel {
    grid-template-columns: 1fr;
    gap: 48px;
  }

  .lp-hero-product { display: none; }
  .lp-trio-grid { grid-template-columns: 1fr; border-radius: 20px; }
  .lp-privacy-panel { padding: 36px 28px; }
  .lp-spoke-hub { display: none; }

  .lp-footer-inner { flex-direction: column; align-items: flex-start; gap: 16px; }
  .lp-footer-copy { text-align: left; margin-top: 0; }
}

@media (max-width: 640px) {
  :root { --section-pad: 72px; }
  .lp-nav-links { display: none; }
  .lp-hero { padding: 110px 20px 80px; }
  .lp-ss-main { height: 200px; }
}
</style>
