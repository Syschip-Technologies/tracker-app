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
// Regular prices, struck through beside the launch prices (owner, 2026-10-30). They must be the prices that really
// apply after launch; change them here if that changes.
const REGULAR_PRICES = { USD: { monthly: 999, annual: 6999 }, INR: { monthly: 39900, annual: 279900 } } as const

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
  const regular = REGULAR_PRICES[currency.value]
  return cadence.value === 'monthly'
    ? { amount: format(monthly), per: '/ month', was: format(regular.monthly), save: `Launch price, save ${saving(monthly, regular.monthly)}%`, note: 'Billed monthly. Cancel anytime.' }
    : { amount: format(annual), per: '/ year', was: format(regular.annual), save: `Save ${saving(annual, monthly * 12)}% on monthly`, note: `${format(Math.round(annual / 12))} a month, billed yearly.` }
})
const annualSaving = computed(() => saving(WEB_PRICES[currency.value].annual, WEB_PRICES[currency.value].monthly * 12))

const proMedia = `${Math.round(PLAN_LIMITS.pro.maxStorageBytes / 1e9)} GB`
const highlights = [
  'Unlimited memories, entries and habits',
  `${proMedia} for photos and video`,
  'Web, iPhone and Android, in sync'
]
// Everything in Pro, as a feature table: rows are what people weigh when choosing where to keep their life,
// strongest first; basics are left out on purpose. `value` or `platforms` replaces the check where it says more.
// Claims stay true to the app: no automatic timelines; counts are unlimited (UNLIMITED_COUNT), media is fixed.
type FeatureRow = { label: string, value?: string, platforms?: string[] }
const featureSections: { title: string, toneClass: string, rows: FeatureRow[] }[] = [
  {
    title: 'Your life story',
    toneClass: 'tone-blue',
    rows: [
      { label: 'A visual timeline of your life\'s chapters' },
      { label: 'Start from a few spoken or typed memories' },
      { label: 'Memories resurface on their anniversaries' },
      { label: 'Photos and video on every memory' },
      { label: 'Shareable cards for a single memory' }
    ]
  },
  {
    title: 'Private and yours',
    toneClass: 'tone-teal',
    rows: [
      { label: 'No ads, never sold, not used to train AI' },
      { label: 'Export everything, originals included' },
      { label: 'Encrypted backups' },
      { label: 'Email support from the team that builds it' }
    ]
  },
  {
    title: 'Everywhere, without limits',
    toneClass: 'tone-amber',
    rows: [
      { label: 'Apps that stay in sync', platforms: ['Web', 'iPhone', 'Android'] },
      { label: 'Memories, journal entries and habits', value: 'Unlimited' },
      { label: 'Photo and video storage', value: proMedia }
    ]
  },
  {
    title: 'Your days',
    toneClass: 'tone-rose',
    rows: [
      { label: 'A daily journal with photos' },
      { label: 'Save the days that matter to your story' },
      { label: 'Mood and energy, seen over time' },
      { label: 'Habits with streaks and history' },
      { label: 'Reminders on your phone' },
      { label: 'Search across your whole archive' }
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
  { q: 'Are there any limits?', a: `Memories, journal entries and habits are unlimited. Photos and video share ${proMedia} of storage.` }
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
            <span>Yearly</span>
            <span class="cadence-save">Save {{ annualSaving }}%</span>
          </button>
        </div>

        <div class="plan">
          <div class="plan-head">
            <p class="plan-name">Pro</p>
            <p class="plan-save">{{ price.save }}</p>
          </div>
          <div class="plan-price">
            <s class="plan-was" :aria-label="`Was ${price.was}`">{{ price.was }}</s>
            <UIcon name="i-solar-arrow-right-linear" class="plan-arrow" aria-hidden="true" />
            <p class="plan-amount">{{ price.amount }} <span>{{ price.per }}</span></p>
          </div>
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
        <table class="features">
          <caption class="sr-only">Everything included in Pro</caption>
          <thead>
            <tr>
              <th scope="col"><span class="sr-only">Feature</span></th>
              <th scope="col" class="pro-col">Pro</th>
            </tr>
          </thead>
          <tbody v-for="(section, index) in featureSections" :key="section.title" :class="section.toneClass">
            <tr v-if="index > 0" class="features-gap" aria-hidden="true">
              <td />
              <td class="pro-col" />
            </tr>
            <tr class="features-section">
              <th scope="colgroup">{{ section.title }}</th>
              <td class="pro-col" />
            </tr>
            <tr v-for="row in section.rows" :key="row.label">
              <th scope="row">{{ row.label }}</th>
              <td class="pro-col">
                <span v-if="row.platforms" class="features-platforms">
                  <span v-for="platform in row.platforms" :key="platform">{{ platform }}</span>
                </span>
                <span v-else-if="row.value" class="features-value">{{ row.value }}</span>
                <UIcon v-else name="i-solar-check-circle-bold" class="features-check" aria-label="Included" />
              </td>
            </tr>
          </tbody>
        </table>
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
   a struck-through price is always a real one (REGULAR_PRICES, the prices after launch);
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
  padding: 5px;
  border: 1px solid var(--lp-line-2);
  border-radius: 999px;
  background: var(--lp-surface);
}

.cadence button {
  display: inline-flex;
  min-width: 128px;
  min-height: 68px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 8px 22px;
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

.plan-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
}

.plan-name {
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 13px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.plan-save,
.cadence-save {
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--lp-primary);
  color: #fff;
  font-family: var(--lp-display);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
  white-space: nowrap;
}

/* One row: the regular price struck diagonally on the left, the launch price on the right, both on one baseline
   with the arrow centred in the space between; the note sits below in its own line. */
.plan-price {
  display: grid;
  grid-template-columns: auto minmax(28px, 1fr) auto;
  align-items: baseline;
  margin-top: 22px;
  font-family: var(--lp-display);
  font-size: clamp(28px, 7.5vw, 40px);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.035em;
  line-height: 1.05;
}

.plan-was {
  position: relative;
  color: var(--lp-t3);
  font-weight: 400;
  text-decoration: none;
}

/* A solid diagonal strike in the text's own colour. */
.plan-was::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 0;
  width: 100%;
  height: 2px;
  border-radius: 1px;
  background: currentColor;
  transform: rotate(-12deg);
}

.plan-arrow {
  width: 20px;
  height: 20px;
  align-self: center;
  justify-self: center;
  color: var(--lp-t3);
}

.plan-amount {
  color: var(--lp-t1);
  font-weight: 500;
  white-space: nowrap;
}

.plan-amount span {
  margin-left: 4px;
  color: var(--lp-t2);
  font-size: 16px;
  font-weight: 400;
  letter-spacing: 0;
}

.plan-note {
  margin-top: 10px;
  color: var(--lp-t2);
  font-size: 14px;
  line-height: 1.4;
  text-align: right;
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

/* Everything in Pro: a feature table. One full-height Pro column, tinted like the plan card; each theme opens
   with a divider row in its own story tone, so the eye can jump between sections and run down the checks. */
.features {
  width: 100%;
  max-width: 880px;
  margin: clamp(48px, 7vw, 80px) auto 0;
  border-collapse: separate;
  border-spacing: 0;
  text-align: left;
}

.features th,
.features td {
  padding: 15px 20px;
  border-bottom: 1px solid var(--lp-line);
  vertical-align: middle;
}

.features tbody th {
  color: var(--lp-t1);
  font-size: 16px;
  font-weight: 400;
  line-height: 1.4;
}

.features .pro-col {
  width: 248px;
  background: rgba(59, 130, 246, 0.07);
  text-align: center;
}

.features thead th {
  padding-top: 20px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--lp-line-2);
}

.features thead .pro-col {
  border-radius: 20px 20px 0 0;
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.features tbody:last-child tr:last-child .pro-col {
  border-radius: 0 0 20px 20px;
}

.features tbody:last-child tr:last-child > * {
  border-bottom: 0;
}

/* Section bands: the theme's tone tints the whole row (Pro cell included) and colours its title; a plain gap
   row above each band keeps the Pro column whole while separating the themes. */
.features .features-section > * {
  padding-top: 14px;
  padding-bottom: 14px;
  border-bottom: 0;
  background: color-mix(in srgb, var(--tone) 13%, var(--lp-bg-2));
}

.features .features-section th {
  border-radius: 12px 0 0 12px;
  color: color-mix(in srgb, var(--tone) 75%, white);
  font-family: var(--lp-display);
  font-size: 17px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.features .features-section .pro-col {
  border-radius: 0 12px 12px 0;
}

.features .features-gap > * {
  height: 28px;
  padding: 0;
  border-bottom: 0;
}

.features-check {
  width: 22px;
  height: 22px;
  color: var(--lp-accent-text);
  vertical-align: middle;
}

.features-platforms {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

.features-platforms span {
  padding: 3px 10px;
  border: 1px solid color-mix(in srgb, var(--lp-accent-text) 35%, transparent);
  border-radius: 999px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
}

.features-value {
  display: inline-block;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 15px;
  font-weight: 500;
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

@media (max-width: 420px) {
  .plan-price {
    grid-template-columns: auto minmax(36px, 1fr) auto;
    font-size: 26px;
  }

  .plan-amount span {
    font-size: 14px;
  }
}

@media (max-width: 720px) {
  .features th,
  .features td {
    padding: 13px 12px;
  }

  .features tbody th {
    font-size: 15px;
  }

  .features .pro-col {
    width: 112px;
  }

  .features-value {
    font-size: 13px;
    line-height: 1.35;
  }

  .features .features-section th {
    font-size: 16px;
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
