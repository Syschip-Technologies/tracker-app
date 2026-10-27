<script setup lang="ts">
import { PLAN_LIMITS, TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { WEB_PRICES } from '~~/lib/domain/webBilling'

definePageMeta({ layout: 'landing', ssr: true });
type Billing = 'Monthly' | 'Yearly'
// Annual first (T0049); monthly stays one tap away.
const billing = ref<Billing>('Yearly')
const usd = (minor: number) => `$${(minor / 100).toFixed(2)}`
const price = computed(() => ({
  pro: billing.value === 'Monthly' ? usd(WEB_PRICES.USD.monthly) : usd(WEB_PRICES.USD.annual),
  cadence: billing.value === 'Monthly' ? 'per month' : 'per year'
}))
const trial = PLAN_LIMITS.trial
const storage = (bytes: number) => bytes >= 1e9 ? `${Math.round(bytes / 1e9)} GB` : `${Math.round(bytes / 1e6)} MB`
// Opens the app with Pro details; signed-out visitors return here after signing in (auth middleware keeps the query).
const upgradeTo = '/app?upgrade=pro'
const faqs = [
  { q: 'Can I cancel anytime?', a: 'Yes. Stop renewal in Settings → Plan. Pro stays active until the end of the period you paid for.' },
  { q: 'How does the free trial work?', a: `Every new account gets ${TRIAL_DURATION_DAYS} days of Pro free, with no card needed. Nothing is charged automatically. We email you a day before it ends.` },
  { q: 'What happens when the trial or Pro ends?', a: 'Everything you saved stays yours: you can still view, search, export and delete it. Adding or changing things needs Pro.' },
  { q: 'Which payment methods are supported?', a: 'On the web: cards, and UPI in India (prices in INR include GST). In the iOS and Android apps, subscriptions go through the App Store or Google Play.' },
  { q: 'Is Pro shared across devices?', a: 'Yes. One Pro subscription unlocks your account on the web, iOS and Android.' }
]
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto">
        <h1 class="font-display text-3xl sm:text-4xl font-semibold tracking-tight">Simple, fair pricing</h1>
        <p class="text-muted mt-3">Try everything free for {{ TRIAL_DURATION_DAYS }} days. No card needed.</p>
        <div class="mt-5 flex justify-center">
          <UTabs v-model="billing" :items="[{ label: 'Yearly', value: 'Yearly' }, { label: 'Monthly', value: 'Monthly' }]" />
        </div>
      </div>

      <div class="grid gap-4 mt-8 md:grid-cols-2 max-w-3xl mx-auto">
        <!-- Free trial -->
        <UCard>
          <template #header>
            <h3 class="font-semibold">Free trial</h3>
          </template>
          <div class="text-3xl font-semibold">$0 <span class="text-base font-normal text-muted">for {{ TRIAL_DURATION_DAYS }} days</span></div>
          <p class="text-sm text-muted">Everything in Pro, so you can build your story first.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Every Pro feature, including Life Setup</li>
            <li>• {{ storage(trial.maxStorageBytes) }} of photos and media</li>
            <li>• No card needed, nothing charged automatically</li>
            <li>• Afterwards, everything stays viewable and exportable</li>
          </ul>
          <div class="mt-6">
            <UButton color="neutral" to="/app">Start your free trial</UButton>
          </div>
        </UCard>
        <!-- Pro -->
        <UCard class="border-primary/50">
          <template #header>
            <div class="flex items-center justify-between">
              <h3 class="font-semibold">Pro</h3>
              <UBadge v-if="billing==='Yearly'" color="primary" variant="soft">Best value</UBadge>
            </div>
          </template>
          <div class="text-3xl font-semibold">{{ price.pro }} <span class="text-base font-normal text-muted">{{ price.cadence }}</span></div>
          <p class="text-sm text-muted">For a lifetime of days, habits and memories.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Unlimited habits</li>
            <li>• Unlimited memories and phases</li>
            <li>• {{ storage(PLAN_LIMITS.pro.maxStorageBytes) }} of photos and media</li>
            <li>• Unlimited journal, search and export</li>
          </ul>
          <div class="mt-6">
            <UButton color="primary" :to="upgradeTo">Get Pro</UButton>
          </div>
        </UCard>
      </div>
      <!-- FAQ -->
      <div class="mt-12 max-w-3xl mx-auto">
        <h2 class="font-semibold text-xl mb-4">FAQ</h2>
        <UAccordion :items="faqs.map(f=>({ label: f.q, content: f.a }))" />
      </div>

      <!-- CTA -->
      <UCard class="mt-10">
        <div class="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <h3 class="font-semibold">Ready to get started?</h3>
            <p class="text-sm text-muted">Start your {{ TRIAL_DURATION_DAYS }}-day free trial. No card needed.</p>
          </div>
          <UButton color="primary" to="/app">Start your free trial</UButton>
        </div>
      </UCard>
    </div>
  </section>
</template>
