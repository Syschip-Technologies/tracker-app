<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true });

type Billing = 'Monthly' | 'Yearly'
const billing = ref<Billing>('Monthly')

const price = computed(() => ({
  plus: billing.value === 'Monthly' ? '$5' : '$50',
  cadence: billing.value === 'Monthly' ? 'per month' : 'per year'
}))

const faqs = [
  { q: 'Can I cancel anytime?', a: 'Yes. You can cancel in one click from your account. Your plan remains active until the end of the billing period.' },
  { q: 'Do you offer refunds?', a: 'We offer a 7‑day refund window on first‑time Plus purchases. Lifetime plan is non‑refundable.' },
  { q: 'What happens to my data if I cancel?', a: 'Your data remains available locally. You can export anytime from the app. Plus features are disabled after the billing period.' },
  { q: 'Do you have student/educator discounts?', a: 'Yes — contact support with proof and we will arrange a discount code.' }
]
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto">
        <h1 class="font-display text-3xl sm:text-4xl font-semibold tracking-tight">Simple, fair pricing</h1>
        <p class="text-muted mt-3">Start free. Upgrade when you’re ready.</p>
        <div class="mt-5 flex justify-center">
          <UTabs :items="[{ label: 'Monthly', value: 'Monthly' }, { label: 'Yearly', value: 'Yearly' }]" v-model="billing" />
        </div>
      </div>

      <div class="grid gap-4 mt-8 md:grid-cols-3">
        <!-- Free -->
        <UCard>
          <template #header>
            <h3 class="font-semibold">Free</h3>
          </template>
          <div class="text-3xl font-semibold">$0</div>
          <p class="text-sm text-muted">Journal edits for current year. Up to 3 habits.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Current year journal editing</li>
            <li>• Up to 3 habits</li>
            <li>• Local export</li>
          </ul>
          <div class="mt-6">
            <UButton color="neutral" to="/app">Start Free</UButton>
          </div>
        </UCard>

        <!-- Plus -->
        <UCard class="border-primary/50">
          <template #header>
            <div class="flex items-center justify-between">
              <h3 class="font-semibold">Plus</h3>
              <UBadge v-if="billing==='Yearly'" color="primary" variant="soft">Most popular</UBadge>
            </div>
          </template>
          <div class="text-3xl font-semibold">{{ price.plus }} <span class="text-base font-normal text-muted">{{ price.cadence }}</span></div>
          <p class="text-sm text-muted">Unlimited journal, unlimited habits.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Unlimited journal editing</li>
            <li>• Unlimited habits</li>
            <li>• Priority support</li>
          </ul>
          <div class="mt-6">
            <UButton color="primary" to="/app">Go Plus</UButton>
          </div>
          <p v-if="billing==='Yearly'" class="text-xs text-muted mt-2">Save 2 months with yearly.</p>
        </UCard>

        <!-- Lifetime -->
        <UCard>
          <template #header>
            <h3 class="font-semibold">Lifetime</h3>
          </template>
          <div class="text-3xl font-semibold">$140 <span class="text-base font-normal text-muted">one‑time</span></div>
          <p class="text-sm text-muted">Pay once, get Plus forever.</p>
          <ul class="mt-4 space-y-2 text-sm">
            <li>• Everything in Plus</li>
            <li>• One‑time purchase</li>
            <li>• Future updates included</li>
          </ul>
          <div class="mt-6">
            <UButton color="neutral" to="/app">Get Lifetime</UButton>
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
