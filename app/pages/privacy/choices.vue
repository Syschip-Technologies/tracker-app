<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Your privacy choices · All My Days' })
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
      <h1 class="font-display text-2xl font-semibold tracking-tight mb-4">Your privacy choices</h1>
      <UCard>
        <div class="space-y-4 text-sm leading-relaxed text-muted">
          <p>Everything below works from the app or from <NuxtLink to="/app" class="underline underline-offset-2">allmydays.co</NuxtLink> in a browser; you do not need to install anything. If you cannot sign in, email {{ LEGAL_COMPANY.email }}. The <NuxtLink to="/privacy" class="underline underline-offset-2">Privacy Policy</NuxtLink> has the details.</p>

          <section id="export" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Get a copy of your data</h2>
            <p>In the app, open Settings → Account → Export data. On the web, sign in and open <NuxtLink to="/app/settings/data" class="underline underline-offset-2">Your data and account</NuxtLink>. You get a ZIP with your journal, habits, My Story, settings, reminders and original media. The download stays available for seven days.</p>
          </section>

          <section id="delete-account" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Delete your account</h2>
            <p>In the app, open Settings → Account → Delete account. On the web, sign in and open <NuxtLink to="/app/settings/data" class="underline underline-offset-2">Your data and account</NuxtLink>. You confirm with a code sent to your email, or by signing in again with Apple or Google. Access ends straight away, and your content, media, exports and sign-in are then deleted. Payment records the law requires us to keep, and provider copies on their own schedules, are removed later as the Privacy Policy explains.</p>
            <p>If you subscribe through the App Store or Google Play, cancel the subscription in the store first; deleting your account does not cancel it. A web subscription stops renewing when you delete your account.</p>
            <p><strong class="text-highlighted">Cannot sign in?</strong> Email {{ LEGAL_COMPANY.email }}, ideally from your account's email address, and tell us what you need. We confirm the request comes from the account owner before deleting anything, and can verify you another way if you no longer have that inbox. We respond without undue delay and normally within one month.</p>
          </section>

          <section id="analytics" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Optional usage analytics</h2>
            <p>Off unless you choose Accept. Change it any time in Settings → Privacy. Turning it off stops new collection on that device straight away and, once saved, for your account.</p>
          </section>

          <section id="life-setup" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">AI drafts in Life Setup</h2>
            <p>Nothing is sent for an AI draft unless you choose Create draft. You can skip Life Setup and add memories yourself in My Story. Discarded drafts are deleted, and unfinished drafts expire seven days after creation.</p>
          </section>

          <section id="notifications" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Notifications and email</h2>
            <p>Turn reminders off in Settings → Notifications, or turn off notifications for All My Days in your phone's settings. We send only account, security, billing, support and important service or legal emails, never marketing.</p>
          </section>

          <section id="other-requests" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Corrections and other requests</h2>
            <p>You can edit your content and name in the app. For anything else, such as access to the personal data we hold about you, an objection, or a complaint, email {{ LEGAL_COMPANY.email }}. We acknowledge complaints within 48 hours and redress them within one month of receipt. Grievance officer: {{ LEGAL_COMPANY.grievanceOfficer }}.</p>
          </section>
        </div>
      </UCard>
      </div>
    </div>
  </section>
</template>
