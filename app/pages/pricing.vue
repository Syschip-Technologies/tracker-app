<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true });

type Billing = 'Monthly' | 'Yearly'
const billing = ref<Billing>('Monthly')

// Web list prices in minor units; INR includes GST for Indian consumers.
const PRICES = { USD: { monthly: 799, annual: 4999 }, INR: { monthly: 29900, annual: 199900 } }
const currency = useVisitorCurrency()
const format = (minor: number, code: 'USD' | 'INR' = currency.value) => new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
  style: 'currency',
  currency: code,
  maximumFractionDigits: minor % 100 === 0 ? 0 : 2
}).format(minor / 100)

const price = computed(() => {
  const { monthly, annual } = PRICES[currency.value]
  return {
    free: format(0),
    pro: format(billing.value === 'Monthly' ? monthly : annual),
    cadence: billing.value === 'Monthly' ? 'per month' : 'per year',
    yearlySaving: Math.round((1 - annual / (monthly * 12)) * 100)
  }
})

// Each visitor sees their own currency; this line shows the other so every price is on one page.
const otherPrices = computed(() => {
  const other = currency.value === 'INR' ? 'USD' : 'INR'
  const { monthly, annual } = PRICES[other]
  const amounts = `${format(monthly, other)} per month or ${format(annual, other)} per year`
  return other === 'INR'
    ? `In India, Pro is ${amounts}, including GST, payable by card or UPI.`
    : `Outside India, Pro is ${amounts}, payable by card.`
})

const faqs = [
  { q: 'Can I cancel anytime?', a: 'Yes. You can cancel in one click from your account. Your plan remains active until the end of the billing period.' },
  { q: 'Do you offer refunds?', a: 'Your first Pro purchase on the web or Google Play can be refunded in full within 14 days. App Store refunds are handled by Apple.' },
  { q: 'What happens to my data if I cancel?', a: 'Your content stays in your account, and you can export it anytime from the app. Pro features end after the billing period.' },
  { q: 'Do you have student/educator discounts?', a: 'Yes — contact support with proof and we will arrange a discount code.' }
]
</script>

<template>
  <section class="py-8 lg:py-12">
    <UContainer>
      <div class="text-center max-w-2xl mx-auto">
        <h1 class="font-display text-3xl sm:text-4xl font-semibold tracking-tight">Simple, fair pricing</h1>
        <p class="text-muted mt-3">Start free. Upgrade when you’re ready.</p>
        <div class="mt-5 flex justify-center">
          <UTabs :items="[{ label: 'Monthly', value: 'Monthly' }, { label: 'Yearly', value: 'Yearly' }]" v-model="billing" />
        </div>
      </div>

      <div class="grid gap-4 mt-8 md:grid-cols-2 max-w-3xl mx-auto">
        <!-- Free -->
        <UCard>
          <template #header>
            <h3 class="font-semibold">Free</h3>
          </template>
          <div class="text-3xl font-semibold">{{ price.free }}</div>
          <p class="text-sm text-muted">Get started and keep your first memories.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Up to 3 active habits</li>
            <li>• Up to 8 Story items</li>
            <li>• 250 MB of media</li>
          </ul>
          <div class="mt-6">
            <UButton color="neutral" to="/app">Start Free</UButton>
          </div>
        </UCard>

        <!-- Pro -->
        <UCard class="border-primary/50">
          <template #header>
            <div class="flex items-center justify-between">
              <h3 class="font-semibold">Pro</h3>
              <UBadge v-if="billing==='Yearly'" color="primary" variant="soft">Most popular</UBadge>
            </div>
          </template>
          <div class="text-3xl font-semibold">{{ price.pro }} <span class="text-base font-normal text-muted">{{ price.cadence }}</span></div>
          <p class="text-sm text-muted">Room for your whole story.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Up to 200 active habits</li>
            <li>• Up to 5,000 Story items</li>
            <li>• 20 GB of media</li>
          </ul>
          <div class="mt-6">
            <UButton color="primary" to="/app">Go Pro</UButton>
          </div>
          <p v-if="billing==='Yearly'" class="text-xs text-muted mt-2">Save {{ price.yearlySaving }}% with yearly.</p>
        </UCard>
      </div>
      <p class="text-sm text-muted text-center mt-4">
        {{ currency === 'INR' ? 'Prices in INR include GST.' : 'Prices in USD.' }} {{ otherPrices }}
        Subscriptions renew automatically until you cancel.
      </p>

      <!-- FAQ -->
      <div class="mt-12 max-w-3xl mx-auto">
        <h2 class="font-semibold text-xl mb-4">FAQ</h2>
        <UAccordion :items="faqs.map(f=>({ label: f.q, content: f.a }))" />
        <p class="text-sm text-muted mt-4">
          Full terms: <NuxtLink to="/terms#refunds" class="underline">refunds and cancellation</NuxtLink>,
          <NuxtLink to="/privacy" class="underline">privacy</NuxtLink>. Questions: <a href="mailto:operator-10@example.invalid" class="underline">operator-10@example.invalid</a>
        </p>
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
    </UContainer>
  </section>
</template>
