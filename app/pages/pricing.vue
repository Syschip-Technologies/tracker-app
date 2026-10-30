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
  'Unlimited memories, entries and habits',
  `${proMedia} for photos and video`,
  'Web, iPhone and Android, in sync'
]
// Everything in Pro, as a feature table: what people weigh when choosing where to keep their life (the story
// itself, daily capture, and whether it is safe, private and theirs to take). Basics are left out on purpose.
// Claims stay true to the app: no automatic timelines; "unlimited" is fair use (Terms #plans), media is fixed.
const featureGroups = [
  {
    icon: 'i-solar-history-line-duotone',
    title: 'Your life story',
    items: [
      'A visual timeline of your life\'s chapters',
      'Start from a few spoken or typed memories',
      'Photos and video on every memory',
      'Memories resurface on their anniversaries',
      'Shareable cards for a single memory'
    ]
  },
  {
    icon: 'i-solar-notebook-line-duotone',
    title: 'Your days',
    items: [
      'A daily journal with photos',
      'Mood and energy, seen over time',
      'Save the days that matter to your story',
      'Habits with streaks and history',
      'Reminders on your phone'
    ]
  },
  {
    icon: 'i-solar-shield-keyhole-line-duotone',
    title: 'Safe, private and yours',
    items: [
      'Search across your whole archive',
      'Export everything, originals included',
      'Encrypted backups',
      'No ads, never sold, not used to train AI',
      'Email support from the team that builds it'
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
  { q: 'Are there any limits?', a: `Memories, entries and habits are unlimited for normal personal use. Photos and video share ${proMedia} of storage.` }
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
            <h3><UIcon :name="group.icon" class="catalogue-icon" aria-hidden="true" />{{ group.title }}</h3>
            <ul>
              <li v-for="item in group.items" :key="item">
                <UIcon name="i-solar-check-circle-line-duotone" class="catalogue-check" aria-hidden="true" />{{ item }}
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

/* Everything in Pro: a feature table without plan columns. Three themed columns of short, ruled rows, each
   with the same check, so the whole offer reads in one glance. */
.catalogue {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 40px clamp(28px, 4vw, 48px);
  margin-top: clamp(48px, 7vw, 80px);
}

.catalogue-group h3 {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--lp-line-2);
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 19px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.catalogue-icon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  color: var(--lp-accent-text);
}

.catalogue-group ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.catalogue-group li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px solid var(--lp-line);
  color: var(--lp-t1);
  font-size: 16px;
  line-height: 1.4;
}

.catalogue-check {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: var(--lp-accent-text);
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

@media (max-width: 1000px) {
  .catalogue {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .catalogue {
    grid-template-columns: minmax(0, 1fr);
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
