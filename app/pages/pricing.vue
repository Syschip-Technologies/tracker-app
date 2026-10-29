<script setup lang="ts">
import { PLAN_LIMITS } from '~~/lib/domain/billing'
import { WEB_PRICES } from '~~/lib/domain/webBilling'

definePageMeta({ layout: 'landing', ssr: true });
type Billing = 'Monthly' | 'Yearly'
const billing = ref<Billing>('Monthly')
const usd = (minor: number) => `$${(minor / 100).toFixed(2)}`
const price = computed(() => ({
  pro: billing.value === 'Monthly' ? usd(WEB_PRICES.USD.monthly) : usd(WEB_PRICES.USD.annual),
  cadence: billing.value === 'Monthly' ? 'per month' : 'per year'
}))
const free = PLAN_LIMITS.free
const storage = (bytes: number) => bytes >= 1e9 ? `${Math.round(bytes / 1e9)} GB` : `${Math.round(bytes / 1e6)} MB`
// Opens the app with Pro details; signed-out visitors return here after signing in (auth middleware keeps the query).
const upgradeTo = '/app?upgrade=pro'
const faqs = [
  { q: 'Can I cancel anytime?', a: 'Yes. Stop renewal in Settings → Plan. Pro stays active until the end of the period you paid for.' },
  { q: 'What happens to my data if I stop Pro?', a: 'Everything you saved stays yours and keeps showing. Free limits only apply to adding more.' },
  { q: 'Which payment methods are supported?', a: 'On the web: cards, and UPI in India (prices in INR include GST). In the iOS and Android apps, subscriptions go through the App Store or Google Play.' },
  { q: 'Is Pro shared across devices?', a: 'Yes. One Pro subscription unlocks your account on the web, iOS and Android.' }
]
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto">
        <h1 class="font-display text-3xl sm:text-4xl font-semibold tracking-tight">Simple, fair pricing</h1>
        <p class="text-muted mt-3">Start free. Upgrade when you’re ready.</p>
        <div class="mt-5 flex justify-center">
          <UTabs v-model="billing" :items="[{ label: 'Monthly', value: 'Monthly' }, { label: 'Yearly', value: 'Yearly' }]" />
        </div>
      </div>

      <div class="grid gap-4 mt-8 md:grid-cols-2 max-w-3xl mx-auto">
        <!-- Free -->
        <UCard>
          <template #header>
            <h3 class="font-semibold">Free</h3>
          </template>
          <div class="text-3xl font-semibold">$0</div>
          <p class="text-sm text-muted">Everything you need to start your archive.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Unlimited journal</li>
            <li>• Up to {{ free.maxActiveHabits }} active habits</li>
            <li>• Up to {{ free.maxStoryItems }} memories and phases</li>
            <li>• {{ storage(free.maxStorageBytes) }} of photos and media</li>
          </ul>
          <div class="mt-6">
            <UButton color="neutral" to="/app">Start free</UButton>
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
            <li>• Everything in Free</li>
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
            <p class="text-sm text-muted">Open the app and start logging in seconds.</p>
          </div>
          <UButton color="primary" to="/app">Open App</UButton>
        </div>
      </UCard>
    </div>
  </section>
</template>
