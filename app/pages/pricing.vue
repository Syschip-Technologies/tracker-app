<script setup lang="ts">
import { PLAN_LIMITS, TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { formatWebMoney, WEB_PRICES, WEB_REGULAR_PRICES, webTaxNote } from '~~/lib/domain/webBilling'

definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })
usePublicPageSeo({
  path: '/pricing',
  title: 'Pricing · All My Days',
  description: 'One plan, Pro. Start with a free trial, no card needed.'
})

// Pricing strategy (docs/landing-strategy.md): one plan, entered through the trial; yearly selected by default.
const TRIAL_DAYS = TRIAL_DURATION_DAYS
const TRIAL_MEDIA = `${Math.round(PLAN_LIMITS.trial.maxStorageBytes / 1e9)} GB`
const trialNote = `${TRIAL_DAYS} days of Pro free. No card needed.`
const { signupLink } = usePublicFunnel()

type Cadence = 'monthly' | 'annual'
// Monthly is the first tab, yearly the default (owner, 2026-10-30).
const cadence = ref<Cadence>('annual')
// Resolved before render (server, and client navigation), from the same resolver checkout uses.
await seedVisitorCurrency()
const currency = useVisitorCurrency()
// Regular prices (struck through beside the launch prices) and the money format live with WEB_PRICES.
const REGULAR_PRICES = WEB_REGULAR_PRICES
const format = (minor: number) => formatWebMoney(minor, currency.value)
const withTax = (note: string) => [note, webTaxNote(currency.value)].filter(Boolean).join(' ')
const saving = (paid: number, instead: number) => Math.round((1 - paid / instead) * 100)

const price = computed(() => {
  const { annual, monthly } = WEB_PRICES[currency.value]
  const regular = REGULAR_PRICES[currency.value]
  return cadence.value === 'monthly'
    ? { amount: format(monthly), per: '/ month', was: format(regular.monthly), save: `Launch price, save ${saving(monthly, regular.monthly)}%`, note: withTax('Billed monthly. Cancel anytime.') }
    : { amount: format(annual), per: '/ year', was: format(regular.annual), save: `Save ${saving(annual, monthly * 12)}% on monthly`, note: withTax(`${format(Math.round(annual / 12))} a month, billed yearly.`) }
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
  { q: 'Which payment methods are supported?', a: 'On the web: cards, and UPI in India. Prices are shown in your local currency where we offer one (euros, pounds, Canadian and Australian dollars, rupees), otherwise in US dollars; prices in euros and pounds include VAT, and prices in rupees include GST. In the iOS and Android apps, subscriptions go through the App Store or Google Play.' },
  { q: 'Is Pro shared across devices?', a: 'Yes. One Pro subscription unlocks your account on the web, iPhone and Android, and your archive stays in sync across them.' },
  { q: 'Are there any limits?', a: `Memories, journal entries and habits are unlimited. Photos and video share ${proMedia} of storage.` },
  { q: 'How is All My Days different from Day One or Apple Journal?', a: 'They\'re journals for writing about your days. All My Days keeps the story around them: the chapters of your life and the memories inside them on one timeline, with a light daily journal and habits beside it. [Side-by-side comparisons](/compare) cover what each is for, price, devices, privacy and export.' }
]
</script>

<template>
  <main>
    <section class="pricing-head tone-a">
      <div class="wrap">
        <h1 class="title title-xl">One plan. <span class="accent">Your whole story.</span></h1>
        <p class="lede">Start with {{ TRIAL_DAYS }} days of Pro, free. No card needed.</p>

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
          <NuxtLink :to="signupLink('pricing', 'plan')" class="btn-solid plan-cta">Start your free trial</NuxtLink>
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
          <tbody v-for="section in featureSections" :key="section.title" :class="section.toneClass">
            <tr class="features-section">
              <th scope="colgroup" colspan="2">{{ section.title }}</th>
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
            <p><MarketingRich :text="item.a" /></p>
          </details>
        </div>
      </div>
    </section>

    <section class="closing tone-a">
      <h2 class="closing-title">Begin your <span class="accent">timeline.</span></h2>
      <p class="fine">{{ trialNote }}</p>
      <div class="closing-actions">
        <NuxtLink :to="signupLink('pricing', 'closing')" class="btn-solid">Start your free trial</NuxtLink>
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


/* One row stretched across the card: the regular price struck diagonally at the left end, the launch price at the
   right end, the arrow in the middle of the space between, all on one baseline; the note sits below, right-aligned. */
.plan-price {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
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
  flex-shrink: 0;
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

/* Section rows: a centred uppercase title in the theme's tone across the whole table, ruled above and below with
   the stronger line token (row rules use the quieter one) and left untinted; a section's last row has no rule. */
.features .features-section th {
  padding-top: 14px;
  padding-bottom: 12px;
  border-top: 1px solid var(--lp-line-2);
  border-bottom: 1px solid var(--lp-line-2);
  color: color-mix(in srgb, var(--tone) 80%, white);
  font-family: var(--lp-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-align: center;
  text-transform: uppercase;
}

.features tbody + tbody .features-section th {
  padding-top: 18px;
}

.features tbody tr:last-child > * {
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
    font-size: 26px;
  }

  .plan-amount span {
    font-size: 14px;
  }
}

/* The narrowest phones: tighter card padding and row gaps first, then a smaller price, so both prices and the arrow
   stay on one row inside the card (yearly INR is the widest case). */
@media (max-width: 370px) {
  .plan {
    padding-inline: 20px;
  }

  .plan-price {
    gap: 8px;
    font-size: 24px;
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
    letter-spacing: 0.12em;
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
