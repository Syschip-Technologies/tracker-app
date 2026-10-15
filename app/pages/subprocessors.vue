<!--
  Internal drafting notes (T0040): processing locations, DPAs/transfer mechanisms and each provider's configured retention are not yet verified,
  so no regions or retention periods are published here. Add a provider only when it is enabled in production; a package dependency alone is not proof of collection.
-->
<script setup lang="ts">
import { SUPPORT_EMAIL } from '~/utils/legalDocuments'

definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Service providers · All My Days', description: 'The companies that help run All My Days, what they do and what information they receive.' })
const mailto = `mailto:${SUPPORT_EMAIL}`

type Provider = { name: string; purpose: string; data: string; role: string; policy: string }

const processors: Provider[] = [
  { name: 'Cloudflare', purpose: 'Hosting, database, private media storage, content delivery, security and service email delivery.', data: 'All account and content data stored in the app, uploaded media, exports, email addresses for service emails, and network information such as IP addresses.', role: 'Service provider (processor)', policy: 'https://www.cloudflare.com/privacypolicy/' },
  { name: 'Supabase', purpose: 'Sign-in, passwords, sessions and account authentication.', data: 'Email address, sign-in identifiers, hashed password, session and security logs.', role: 'Service provider (processor)', policy: 'https://supabase.com/privacy' },
  { name: 'Google Gemini API', purpose: 'Creating Life Setup drafts, only after you agree in the app.', data: 'The text or recording you share for Life Setup, your birth date and your enabled Story category labels.', role: 'Service provider; Google may retain data for safety and legal purposes under its terms', policy: 'https://ai.google.dev/gemini-api/terms' },
  { name: 'RevenueCat', purpose: 'Managing subscriptions and Pro access across the web, iOS and Android.', data: 'Opaque account identifier, plan, purchase and renewal events, store and payment provider identifiers.', role: 'Service provider (processor)', policy: 'https://www.revenuecat.com/privacy/' },
  { name: 'PostHog', purpose: 'Optional usage analytics, only if you choose Accept.', data: 'Content-free product events with an opaque identifier, platform and bounded counts.', role: 'Service provider (processor)', policy: 'https://posthog.com/privacy' },
  { name: 'Sentry', purpose: 'Error reporting and diagnostics.', data: 'Sanitized error reports with error types, route templates, source locations and an opaque account identifier.', role: 'Service provider (processor)', policy: 'https://sentry.io/privacy/' },
  { name: 'Firebase Cloud Messaging (Google)', purpose: 'Delivering the push notifications you turn on.', data: 'Device push token and the notification being delivered.', role: 'Service provider (processor)', policy: 'https://firebase.google.com/support/privacy' },
  { name: 'Purelymail', purpose: 'Our support mailbox.', data: 'Messages you send us, your email address and our replies.', role: 'Service provider (processor)', policy: 'https://purelymail.com/privacy' }
]

const controllers: Provider[] = [
  { name: 'Apple', purpose: 'App Store purchases and refunds, Sign in with Apple, and push notification delivery on iPhone.', data: 'Purchase and subscription records, Apple sign-in identifier and email (or relay email), device push token.', role: 'Independent controller for its own services', policy: 'https://www.apple.com/legal/privacy/' },
  { name: 'Google Play', purpose: 'Google Play purchases and refunds on Android.', data: 'Purchase and subscription records.', role: 'Independent controller for its own services', policy: 'https://policies.google.com/privacy' },
  { name: 'Google (Sign in with Google)', purpose: 'Signing in with your Google account, if you choose it.', data: 'Google account identifier, name and email address.', role: 'Independent controller for its own services', policy: 'https://policies.google.com/privacy' },
  { name: 'Cashfree Payments', purpose: 'Web subscription payments, renewals and refunds.', data: 'Payment details you enter at checkout, billing country and State, phone number if provided, email address, and transaction records.', role: 'Payment provider; independent controller for payment and regulatory records', policy: 'https://www.cashfree.com/privacy-policy/' }
]
</script>

<template>
  <LegalDocument current="providers" title="Service providers" effective="15 October 2026" version="1.0">
    <section id="overview">
      <p>These companies help us run All My Days. Service providers process information on our behalf and only for the purposes listed. Payment, app store and sign-in providers also act under their own terms and privacy policies when you use their services. We do not sell personal information to any of them. Read the <NuxtLink to="/privacy">Privacy Policy</NuxtLink> for the full picture.</p>
    </section>

    <section id="processors">
      <h2>Providers that process data for us</h2>
      <dl class="divide-y divide-default/60">
        <div v-for="provider in processors" :key="provider.name" class="space-y-1 py-3 first:pt-0">
          <dt class="font-semibold text-highlighted">{{ provider.name }}</dt>
          <dd>{{ provider.purpose }}</dd>
          <dd><strong>Data:</strong> {{ provider.data }}</dd>
          <dd><strong>Role:</strong> {{ provider.role }} · <a :href="provider.policy" target="_blank" rel="noopener">Privacy information</a></dd>
        </div>
      </dl>
    </section>

    <section id="independent">
      <h2>Payment, store and sign-in providers</h2>
      <dl class="divide-y divide-default/60">
        <div v-for="provider in controllers" :key="provider.name" class="space-y-1 py-3 first:pt-0">
          <dt class="font-semibold text-highlighted">{{ provider.name }}</dt>
          <dd>{{ provider.purpose }}</dd>
          <dd><strong>Data:</strong> {{ provider.data }}</dd>
          <dd><strong>Role:</strong> {{ provider.role }} · <a :href="provider.policy" target="_blank" rel="noopener">Privacy information</a></dd>
        </div>
      </dl>
    </section>

    <section id="locations">
      <h2>Where data is processed</h2>
      <p>These providers operate in several countries, so information may be processed outside the country where you live. See <NuxtLink to="/privacy#transfers">International processing</NuxtLink>.</p>
    </section>

    <section id="updates">
      <h2>Changes</h2>
      <p>We update this page when we add or change a provider. Questions: <a :href="mailto">{{ SUPPORT_EMAIL }}</a>.</p>
    </section>
  </LegalDocument>
</template>
