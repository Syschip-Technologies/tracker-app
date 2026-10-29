<script setup lang="ts">
import { PLAN_LIMITS } from '~~/lib/domain/billing'
import { WEB_PRICES } from '~~/lib/domain/webBilling'

definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })
useSeoMeta({
  title: 'Pricing · All My Days',
  description: 'One plan, Pro. Start with a free trial, no card needed.'
})

// Pricing strategy (docs/landing-strategy.md): one plan, entered through the trial; annual first.
// Matches TRIAL_DURATION_DAYS and PLAN_LIMITS.trial (T0051); import them once T0051 reaches this branch.
const TRIAL_DAYS = 7
const TRIAL_MEDIA = '2 GB'
const trialNote = `${TRIAL_DAYS} days of Pro free. No card needed.`

type Cadence = 'annual' | 'monthly'
const cadence = ref<Cadence>('annual')
const currency = useVisitorCurrency()

// Fixed locales keep server and client output identical.
const format = (minor: number, digits = 2) => new Intl.NumberFormat(currency.value === 'INR' ? 'en-IN' : 'en-US', {
  style: 'currency',
  currency: currency.value,
  minimumFractionDigits: currency.value === 'INR' ? 0 : digits,
  maximumFractionDigits: currency.value === 'INR' ? 0 : digits
}).format(minor / 100)

const price = computed(() => {
  const { annual, monthly } = WEB_PRICES[currency.value]
  return cadence.value === 'annual'
    ? { amount: format(annual), per: 'a year', note: `About ${format(Math.round(annual / 12))} a month, billed yearly.` }
    : { amount: format(monthly), per: 'a month', note: 'Billed monthly. Cancel anytime.' }
})
const annualSaving = computed(() => {
  const { annual, monthly } = WEB_PRICES[currency.value]
  return Math.round((1 - annual / (monthly * 12)) * 100)
})

const proMedia = `${Math.round(PLAN_LIMITS.pro.maxStorageBytes / 1e9)} GB`
// Grouped in the landing page's order of value: story, today, rediscovery, ownership.
const featureGroups = [
  { title: 'Your story', items: ['A timeline of your life\'s chapters and memories', 'Photos and videos on every memory', 'Start from a few spoken or typed memories'] },
  { title: 'Keep today', items: ['A daily journal with photos, mood and energy', 'Habits, with reminders when you want them'] },
  { title: 'Rediscover', items: ['Memories from years ago return on ordinary days', 'Search everything you have kept'] },
  { title: 'Yours, and private', items: [`${proMedia} for photos and video`, 'Export or delete everything, any time', 'No ads, and never used to train AI'] }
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
  { q: 'Is Pro shared across devices?', a: 'Yes. One Pro subscription unlocks your account on the web, iOS and Android.' }
]
</script>

<template>
  <main>
    <section class="pricing-head tone-a">
      <div class="wrap">
        <p class="chapter"><span>Pricing</span>One plan</p>
        <h1 class="title title-xl">One plan. <span class="accent">Your whole story.</span></h1>
        <p class="lede">Start with {{ TRIAL_DAYS }} days of Pro, free. No card needed, and nothing is charged automatically.</p>

        <div class="cadence" role="group" aria-label="Billing period">
          <button type="button" :aria-pressed="cadence === 'annual'" @click="cadence = 'annual'">
            Yearly <span class="cadence-save">Save {{ annualSaving }}%</span>
          </button>
          <button type="button" :aria-pressed="cadence === 'monthly'" @click="cadence = 'monthly'">Monthly</button>
        </div>

        <div class="plan">
          <div class="plan-offer">
            <p class="plan-name">Pro</p>
            <p class="plan-price">{{ price.amount }} <span>{{ price.per }}</span></p>
            <p class="plan-note">{{ price.note }}</p>
            <NuxtLink to="/login?tab=signup" class="btn-solid plan-cta">Start your free trial</NuxtLink>
            <p class="fine">{{ trialNote }}</p>
          </div>
          <div class="plan-features">
            <div v-for="group in featureGroups" :key="group.title" class="feature-group">
              <p class="feature-title">{{ group.title }}</p>
              <ul>
                <li v-for="item in group.items" :key="item">{{ item }}</li>
              </ul>
            </div>
          </div>
        </div>
        <p class="fine plan-platforms">On the web now · iPhone and Android apps coming soon. One subscription covers them all.</p>
      </div>
    </section>

    <section class="chapter-section tone-b">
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

    <section class="chapter-section tone-a">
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

    <section class="closing tone-b">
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
/* Invariants: one plan only (no decoy tiers); prices come from WEB_PRICES in the visitor's checkout currency;
   the trial and what follows it are always stated beside the price. */
.pricing-head {
  padding: clamp(132px, 16vw, 176px) var(--lp-gutter) clamp(72px, 9vw, 112px);
  text-align: center;
}

.cadence {
  display: inline-flex;
  margin-top: 36px;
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

/* The plan: offer on one side, what it holds on the other. */
.plan {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  margin-top: 32px;
  border: 1px solid var(--lp-line-2);
  border-radius: 28px;
  background:
    radial-gradient(90% 70% at 0% 0%, rgba(59, 130, 246, 0.1), transparent 60%),
    var(--lp-surface);
  text-align: left;
}

.plan-offer {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: clamp(28px, 4vw, 48px);
  border-right: 1px solid var(--lp-line);
}

.plan-name {
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 13px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.plan-price {
  margin-top: 14px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(44px, 5vw, 60px);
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

.plan-note {
  margin-top: 10px;
  color: var(--lp-t2);
  font-size: 15px;
}

.plan-cta {
  margin: 32px 0 14px;
}

.plan-features {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 28px 32px;
  padding: clamp(28px, 4vw, 48px);
}

.feature-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 17px;
  font-weight: 500;
}

.feature-group ul {
  display: grid;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.feature-group li {
  position: relative;
  padding-left: 18px;
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.45;
}

.feature-group li::before {
  content: '';
  position: absolute;
  top: 0.62em;
  left: 2px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--lp-accent-text);
}

.plan-platforms {
  margin-top: 22px;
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
  background: var(--lp-bg-2);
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

@media (max-width: 900px) {
  .plan {
    grid-template-columns: minmax(0, 1fr);
  }

  .plan-offer {
    border-right: 0;
    border-bottom: 1px solid var(--lp-line);
  }
}

@media (max-width: 720px) {
  .plan-features {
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
