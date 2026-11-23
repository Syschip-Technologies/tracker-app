<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Service providers · All My Days' })

// Keep in step with the Privacy Policy and docs/legal-launch.md; add a provider here before it receives personal data.
const providers = [
  {
    name: 'Cloudflare',
    purpose: 'Hosting, database, file storage and sending app emails.',
    data: 'All account data and content, including media; email addresses for account, security and billing emails.',
    location: 'Global network; the database and file storage are in the eastern United States.',
    link: 'https://www.cloudflare.com/privacypolicy/'
  },
  {
    name: 'Supabase',
    purpose: 'Sign-in and account sessions.',
    data: 'Email address, name, sign-in method, password hash and session details.',
    location: 'Amazon Web Services, in the region of our Supabase project.',
    link: 'https://supabase.com/privacy'
  },
  {
    name: 'Backblaze',
    purpose: 'Encrypted backup copies for disaster recovery, deleted after about 30 days.',
    data: 'Encrypted copies of the database and sign-in records; Backblaze cannot read them.',
    location: 'United States.',
    link: 'https://www.backblaze.com/company/policy/privacy'
  },
  {
    name: 'Google Gemini API',
    purpose: 'AI suggestions in Life Setup, only when you choose Create draft.',
    data: 'The text or recording you share, your birth date and your Story category names.',
    location: 'United States and other Google locations.',
    link: 'https://ai.google.dev/gemini-api/terms'
  },
  {
    name: 'Google Firebase Cloud Messaging and Apple Push Notification service',
    purpose: 'Delivering reminders to your devices.',
    data: 'Device push tokens, notification text (which can include habit names) and delivery details such as dates and record identifiers. Photo reminders also include a short-lived link to a preview.',
    location: 'United States and other locations.',
    link: 'https://firebase.google.com/support/privacy'
  },
  {
    name: 'RevenueCat',
    purpose: 'Keeping your plan the same across web, iOS and Android.',
    data: 'A random account identifier, purchase identifiers and subscription status.',
    location: 'United States.',
    link: 'https://www.revenuecat.com/privacy'
  },
  {
    name: 'Apple App Store and Google Play',
    purpose: 'In-app purchases. They act on their own account under their own privacy policies.',
    data: 'Purchase and payment details, which they collect directly.',
    location: 'Their own locations.',
    link: 'https://www.apple.com/legal/privacy/'
  },
  {
    name: 'Razorpay',
    purpose: 'Web payments (cards and UPI). Razorpay also acts on its own account under Indian payment rules.',
    data: 'We send your email address, mobile number and subscription instructions. Razorpay collects payment credentials through its own checkout and returns payment and subscription information to us.',
    location: 'India; international card payments also pass through card networks and banks abroad.',
    link: 'https://razorpay.com/privacy/'
  },
  {
    name: 'Sentry',
    purpose: 'Error reports so we can fix problems.',
    data: 'Sanitized error details and a random account identifier; no content.',
    location: 'United States.',
    link: 'https://sentry.io/privacy/'
  },
  {
    name: 'PostHog',
    purpose: 'Optional usage analytics, only if you choose Accept.',
    data: 'Content-free product events and a random account or browser identifier.',
    location: 'United States.',
    link: 'https://posthog.com/privacy'
  },
  {
    name: 'Purelymail',
    purpose: 'Our support mailbox.',
    data: 'Emails you send to support and our replies.',
    location: 'United States.',
    link: 'https://purelymail.com/privacypolicy'
  },
  {
    name: 'Google and Apple sign-in',
    purpose: 'Signing in with your Google or Apple account, if you choose to.',
    data: 'Your name and email address (or Apple\'s private relay address), shared with us by Google or Apple.',
    location: 'Their own locations.',
    link: 'https://policies.google.com/privacy'
  }
] as const
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
      <h1 class="font-display text-2xl font-semibold tracking-tight mb-4">Service providers</h1>
      <UCard>
        <div class="space-y-4 text-sm leading-relaxed text-muted">
          <p>These companies help us run All My Days. Each receives only what it needs for the purpose shown. See the <NuxtLink to="/privacy" class="underline underline-offset-2">Privacy Policy</NuxtLink> for how we protect your data. Updated {{ LEGAL_EFFECTIVE.privacy }}.</p>
          <section v-for="provider in providers" :key="provider.name" class="space-y-1">
            <h2 class="font-display text-lg font-semibold text-highlighted">{{ provider.name }}</h2>
            <p>{{ provider.purpose }} Receives: {{ provider.data }} Where: {{ provider.location }} <a :href="provider.link" target="_blank" rel="noopener" class="underline underline-offset-2">Privacy details</a></p>
          </section>
        </div>
      </UCard>
      </div>
    </div>
  </section>
</template>
