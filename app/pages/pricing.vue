<script setup lang="ts">
import { PLAN_LIMITS } from '~~/lib/domain/billing'
import { WEB_PRICES } from '~~/lib/domain/webBilling'

definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })
useSeoMeta({
  title: 'Pricing · All My Days',
  description: 'One plan, Pro. Start with a free trial, no card needed.'
})

// Pricing strategy (docs/landing-strategy.md): one plan, entered through the trial; yearly selected by default.
// Matches TRIAL_DURATION_DAYS and PLAN_LIMITS.trial (T0051); import them once T0051 reaches this branch.
const TRIAL_DAYS = 7
const TRIAL_MEDIA = '2 GB'
const trialNote = `${TRIAL_DAYS} days of Pro free. No card needed.`

type Cadence = 'monthly' | 'annual'
// Monthly is the first tab, yearly the default (owner, 2026-10-30).
const cadence = ref<Cadence>('annual')
const currency = useVisitorCurrency()
// Regular monthly price, shown struck through beside the launch price (owner, 2026-10-30). It must be the
// price that really applies after launch; change it here if that changes.
const REGULAR_MONTHLY = { USD: 999, INR: 39900 } as const

// Fixed locales keep server and client output identical.
const format = (minor: number) => new Intl.NumberFormat(currency.value === 'INR' ? 'en-IN' : 'en-US', {
  style: 'currency',
  currency: currency.value,
  minimumFractionDigits: currency.value === 'INR' ? 0 : 2,
  maximumFractionDigits: currency.value === 'INR' ? 0 : 2
}).format(minor / 100)
const saving = (paid: number, instead: number) => Math.round((1 - paid / instead) * 100)

const price = computed(() => {
  const { annual, monthly } = WEB_PRICES[currency.value]
  return cadence.value === 'monthly'
    ? { amount: format(monthly), per: '/ month', was: format(REGULAR_MONTHLY[currency.value]), save: `Launch price, save ${saving(monthly, REGULAR_MONTHLY[currency.value])}%`, note: 'Billed monthly. Cancel anytime.' }
    // The yearly comparison is twelve months at today's monthly price.
    : { amount: format(annual), per: '/ year', was: format(monthly * 12), save: `Save ${saving(annual, monthly * 12)}% on monthly`, note: `About ${format(Math.round(annual / 12))} a month, billed yearly.` }
})
const annualSaving = computed(() => saving(WEB_PRICES[currency.value].annual, WEB_PRICES[currency.value].monthly * 12))

const proMedia = `${Math.round(PLAN_LIMITS.pro.maxStorageBytes / 1e9)} GB`
const highlights = [
  'Every feature, nothing held back',
  'Web, iPhone and Android, always in sync',
  `Practically unlimited, with ${proMedia} for photos and video`
]
// Everything in Pro, in the landing page's order of value. Claims stay true to the app: never "automatic"
// timelines; item counts are safety caps raised on request, so "practically unlimited" is accurate.
const featureGroups = [
  {
    numeral: 'I',
    title: 'Your story',
    items: [
      { icon: 'i-solar-history-line-duotone', title: 'A timeline of your life', desc: 'Phases and memories across the years, in one view' },
      { icon: 'i-solar-microphone-3-line-duotone', title: 'Start in minutes', desc: 'Speak or type a few memories, then review your first chapters' },
      { icon: 'i-solar-gallery-wide-line-duotone', title: 'Photos and video', desc: 'On every memory and phase, in full quality' },
      { icon: 'i-solar-palette-line-duotone', title: 'Colour-coded chapters', desc: 'Categories for home, work, travel and people' },
      { icon: 'i-solar-bookmark-line-duotone', title: 'Save a day to your story', desc: 'Keep the days worth remembering on your timeline' },
      { icon: 'i-solar-share-line-duotone', title: 'Share a moment', desc: 'Turn a memory into a card to send' }
    ]
  },
  {
    numeral: 'II',
    title: 'Keep today',
    items: [
      { icon: 'i-solar-notebook-line-duotone', title: 'Daily journal', desc: 'A line or a page, with photos' },
      { icon: 'i-solar-smile-circle-line-duotone', title: 'Mood and energy', desc: 'See how your weeks really felt' },
      { icon: 'i-solar-tag-line-duotone', title: 'Tags and statuses', desc: 'Organise your days your own way' },
      { icon: 'i-solar-fire-line-duotone', title: 'Habits and streaks', desc: 'History charts and milestones' },
      { icon: 'i-solar-bell-line-duotone', title: 'Reminders', desc: 'For habits and journaling, when you want them' }
    ]
  },
  {
    numeral: 'III',
    title: 'Rediscover',
    items: [
      { icon: 'i-solar-calendar-line-duotone', title: 'On this day', desc: 'Memories from a year ago return on ordinary days' },
      { icon: 'i-solar-magnifer-line-duotone', title: 'Search everything', desc: 'Every entry, memory and phase, in seconds' },
      { icon: 'i-solar-medal-ribbon-line-duotone', title: 'Milestones', desc: 'Streaks and achievements, celebrated' }
    ]
  },
  {
    numeral: 'IV',
    title: 'Everywhere, and yours',
    items: [
      { icon: 'i-solar-devices-line-duotone', title: 'Every device, in sync', desc: 'Web, iPhone and Android, one archive' },
      { icon: 'i-solar-infinity-line-duotone', title: 'Practically unlimited', desc: 'Memories, entries and habits, without counting' },
      { icon: 'i-solar-cloud-storage-line-duotone', title: `${proMedia} of media`, desc: 'For photos and video, more whenever you need it' },
      { icon: 'i-solar-lock-keyhole-minimalistic-line-duotone', title: 'Private by default', desc: 'No ads, nothing sold, never used to train AI' },
      { icon: 'i-solar-export-line-duotone', title: 'Export everything', desc: 'Your whole archive, originals included' },
      { icon: 'i-solar-trash-bin-minimalistic-line-duotone', title: 'Leave any time', desc: 'Delete your account from the app' }
    ]
  }
]

const trialSteps = [
  { when: 'Today', title: 'All of Pro, free', desc: `No card. Everything in Pro, with ${TRIAL_MEDIA} for photos and video.` },
  { when: 'A day before it ends', title: 'A reminder email', desc: 'So the end of the trial is never a surprise.' },
  { when: `After ${TRIAL_DAYS} days`, title: 'Pro, or your archive', desc: 'Choose Pro to keep adding. If you don\'t, nothing is charged or deleted: view, search and export everything.' }
]

// Opens the app with Pro details; signed-out visitors return here after signing in (auth middleware keeps the query).
const upgradeTo = '/app?upgrade=pro'
const faqs = [
  { q: 'How does the free trial work?', a: `Every new account gets ${TRIAL_DAYS} days of Pro free, with no card needed. Nothing is charged automatically, and we email you a day before it ends.` },
  { q: 'What happens when the trial or Pro ends?', a: 'Everything you saved stays yours: you can still view, search, export and delete it. Adding or changing things needs Pro.' },
  { q: 'Can I cancel anytime?', a: 'Yes. Stop renewal in Settings → Plan. Pro stays active until the end of the period you paid for.' },
  { q: 'Which payment methods are supported?', a: 'On the web: cards, and UPI in India (prices in INR include GST). In the iOS and Android apps, subscriptions go through the App Store or Google Play.' },
  { q: 'Is Pro shared across devices?', a: 'Yes. One Pro subscription unlocks your account on the web, iPhone and Android, and your archive stays in sync across them.' },
  { q: 'Are there any limits?', a: `Practically none. Memories, entries and habits have generous safety caps you are unlikely to reach, and media starts at ${proMedia}. If you need more, ask and we raise it.` }
]
</script>

<template>
  <main>
    <section class="pricing-head tone-a">
      <div class="wrap">
        <h1 class="title title-xl">One plan. <span class="accent">Your whole story.</span></h1>
        <p class="lede">Start with {{ TRIAL_DAYS }} days of Pro, free.<br>No card needed, and nothing is charged automatically.</p>

        <div class="cadence" role="group" aria-label="Billing period">
          <button type="button" :aria-pressed="cadence === 'monthly'" @click="cadence = 'monthly'">Monthly</button>
          <button type="button" :aria-pressed="cadence === 'annual'" @click="cadence = 'annual'">
            Yearly <span class="cadence-save">Save {{ annualSaving }}%</span>
          </button>
        </div>

        <div class="plan">
          <p class="plan-name">Pro</p>
          <p class="plan-price">{{ price.amount }} <span>{{ price.per }}</span></p>
          <p class="plan-deal"><s :aria-label="`Was ${price.was}`">{{ price.was }}</s> <span>{{ price.save }}</span></p>
          <p class="plan-note">{{ price.note }}</p>
          <NuxtLink to="/login?tab=signup" class="btn-solid plan-cta">Start your free trial</NuxtLink>
          <p class="fine">{{ trialNote }}</p>
          <ul class="plan-highlights">
            <li v-for="item in highlights" :key="item">
              <UIcon name="i-solar-check-circle-line-duotone" aria-hidden="true" />{{ item }}
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section class="chapter-section tone-b">
      <div class="wrap">
        <p class="chapter"><span>Pro</span>Everything included</p>
        <h2 class="title">Everything you need <span class="accent">to keep a life.</span></h2>
        <div class="catalogue">
          <section v-for="group in featureGroups" :key="group.title" class="catalogue-group">
            <h3 class="chapter catalogue-label"><span>{{ group.numeral }}</span>{{ group.title }}</h3>
            <ul>
              <li v-for="item in group.items" :key="item.title">
                <UIcon :name="item.icon" class="catalogue-icon" aria-hidden="true" />
                <p class="catalogue-title">{{ item.title }}</p>
                <p class="catalogue-desc">{{ item.desc }}</p>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </section>

    <section class="chapter-section tone-a">
      <div class="wrap">
        <p class="chapter"><span>Trial</span>How it works</p>
        <h2 class="title">{{ TRIAL_DAYS }} days to <span class="accent">see your story.</span></h2>
        <ol class="trial">
          <li v-for="step in trialSteps" :key="step.when">
            <p class="trial-when">{{ step.when }}</p>
            <p class="trial-title">{{ step.title }}</p>
            <p class="trial-desc">{{ step.desc }}</p>
          </li>
        </ol>
      </div>
    </section>

    <section class="chapter-section tone-b">
      <div class="wrap faq">
        <h2 class="title title-left">Questions, <span class="accent">answered.</span></h2>
        <div class="faq-list">
          <details v-for="item in faqs" :key="item.q">
            <summary>{{ item.q }}</summary>
            <p>{{ item.a }}</p>
          </details>
        </div>
      </div>
    </section>

    <section class="closing tone-a">
      <h2 class="closing-title">Begin your <span class="accent">timeline.</span></h2>
      <p class="fine">{{ trialNote }}</p>
      <div class="closing-actions">
        <NuxtLink to="/login?tab=signup" class="btn-solid">Start your free trial</NuxtLink>
        <NuxtLink :to="upgradeTo" class="btn-quiet">Already trying it? Upgrade</NuxtLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
/* Invariants: one plan only (no decoy tiers); prices come from WEB_PRICES in the visitor's checkout currency, and
   a struck-through price is always a real one (the regular monthly price, or twelve months at today's monthly);
   the trial and what follows it are always stated beside the price. */
.pricing-head {
  padding: clamp(132px, 16vw, 176px) var(--lp-gutter) clamp(72px, 9vw, 112px);
  text-align: center;
}

.pricing-head .lede {
  margin-top: 33px;
}

.cadence {
  display: inline-flex;
  margin-top: 54px;
  padding: 4px;
  border: 1px solid var(--lp-line-2);
  border-radius: 999px;
  background: var(--lp-surface);
}

.cadence button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 20px;
  border-radius: 999px;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 15px;
  transition: background 0.2s, color 0.2s;
}

.cadence button[aria-pressed='true'] {
  background: rgba(255, 255, 255, 0.09);
  color: var(--lp-t1);
}

.cadence-save {
  color: var(--lp-accent-text);
  font-size: 13px;
}

/* The plan: one card, left-aligned throughout, in the page's own palette (one blue accent, no pills). */
.plan {
  max-width: 460px;
  margin: 32px auto 0;
  padding: clamp(28px, 5vw, 44px);
  border: 1px solid var(--lp-line-2);
  border-radius: 28px;
  background:
    radial-gradient(100% 60% at 0% 0%, rgba(59, 130, 246, 0.1), transparent 65%),
    var(--lp-surface);
  text-align: left;
}

.plan-name {
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 13px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.plan-price {
  margin-top: 18px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(52px, 6vw, 64px);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.035em;
  line-height: 1;
}

.plan-price span {
  color: var(--lp-t2);
  font-size: 18px;
  font-weight: 400;
  letter-spacing: 0;
}

.plan-deal {
  margin-top: 14px;
  font-family: var(--lp-display);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.plan-deal s {
  margin-right: 8px;
  color: var(--lp-t3);
}

.plan-deal span {
  color: var(--lp-accent-text);
}

.plan-note {
  margin-top: 4px;
  color: var(--lp-t2);
  font-size: 15px;
}

.plan-cta {
  width: 100%;
  margin: 28px 0 12px;
}

.plan .fine {
  text-align: center;
}

.plan-highlights {
  margin: 24px 0 0;
  padding: 0;
  border-top: 1px solid var(--lp-line);
  list-style: none;
}

.plan-highlights li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 13px 0;
  border-bottom: 1px solid var(--lp-line);
  color: var(--lp-t1);
  font-size: 15px;
  line-height: 1.4;
}

.plan-highlights li:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.plan-highlights li > :first-child {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: var(--lp-accent-text);
}

/* Everything in Pro: a spec sheet. Each theme is a labelled list; every row aligns icon, name and detail in
   the same three columns, so the eye can run down the names alone. */
.catalogue {
  display: grid;
  gap: clamp(48px, 6vw, 64px);
  max-width: 880px;
  margin: clamp(48px, 7vw, 80px) auto 0;
}

.catalogue-label {
  justify-content: flex-start;
  margin-bottom: 0;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--lp-line-2);
  font-weight: 400;
}

.catalogue-group ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.catalogue-group li {
  display: grid;
  grid-template-columns: 24px minmax(0, 15rem) minmax(0, 1fr);
  align-items: center;
  gap: 4px 20px;
  padding: 15px 0;
  border-bottom: 1px solid var(--lp-line);
}

.catalogue-icon {
  width: 22px;
  height: 22px;
  color: var(--lp-accent-text);
}

.catalogue-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 17px;
  font-weight: 500;
  line-height: 1.3;
}

.catalogue-desc {
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.45;
}

/* The trial as a short timeline: three days on one line, like a phase on the spine. */
.trial {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: clamp(48px, 7vw, 80px) 0 0;
  padding: 0;
  list-style: none;
}

.trial li {
  position: relative;
  padding: 34px 28px 0 0;
  border-top: 2px solid color-mix(in srgb, var(--lp-primary) 55%, transparent);
}

.trial li::before {
  content: '';
  position: absolute;
  top: -8px;
  left: 0;
  width: 14px;
  height: 14px;
  border: 2px solid var(--lp-primary);
  border-radius: 50%;
  background: var(--lp-bg);
}

.trial li:last-child {
  border-top-style: dashed;
}

.trial-when {
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 13px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.trial-title {
  margin-top: 8px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 22px;
  font-weight: 500;
}

.trial-desc {
  max-width: 34ch;
  margin-top: 8px;
  color: var(--lp-t2);
  font-size: 16px;
}

@media (max-width: 720px) {
  /* Narrow: the detail drops under the name, still beside the icon. */
  .catalogue-group li {
    grid-template-columns: 24px minmax(0, 1fr);
    align-items: start;
  }

  .catalogue-icon {
    margin-top: 1px;
  }

  .catalogue-desc {
    grid-column: 2;
  }

  /* Stacked, the trial line runs down the left like the story spine. */
  .trial {
    grid-template-columns: minmax(0, 1fr);
  }

  .trial li {
    padding: 0 0 36px 32px;
    border-top: 0;
    border-left: 2px solid color-mix(in srgb, var(--lp-primary) 55%, transparent);
  }

  .trial li::before {
    top: 0;
    left: -8px;
  }

  .trial li:last-child {
    padding-bottom: 0;
    border-left-style: dashed;
  }
}
</style>
