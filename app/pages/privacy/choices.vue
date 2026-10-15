<!--
  Public request route (also the Google Play account-deletion URL): must work signed out and without the app.
  Actions reuse the authenticated controls (/app/settings/data deep link, Settings → Privacy); the email fallback never deletes on an unverified claim.
  Internal note (T0040): support mailbox delivery/ownership and a named request owner are not yet verified.
-->
<script setup lang="ts">
import { SUPPORT_EMAIL } from '~/utils/legalDocuments'

definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Privacy choices · All My Days', description: 'Turn analytics on or off, export your data, delete your account or contact us about your privacy.' })
const mailto = `mailto:${SUPPORT_EMAIL}`
const deletionMailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Account deletion request')}`
const exportData = '/app/settings/data'
const deleteAccount = '/app/settings/data?view=delete'
</script>

<template>
  <LegalDocument current="choices" title="Privacy choices" effective="15 October 2026" version="1.0">
    <section id="overview">
      <p>Use this page to control optional analytics, get a copy of your data, delete your account, or make another privacy request. Most choices take effect straight away in the app. If you can't sign in, email us and we will help.</p>
    </section>

    <section id="analytics">
      <h2>Optional usage analytics</h2>
      <p>Analytics is off unless you chose Accept. To change it, sign in and open <strong>Settings → Privacy → Optional usage analytics</strong> on the web or in the app. Turning it off stops new collection straight away. <NuxtLink to="/privacy#analytics">What analytics includes</NuxtLink>.</p>
      <div class="flex flex-wrap gap-2">
        <UButton to="/app" color="neutral" variant="outline">Open All My Days</UButton>
      </div>
    </section>

    <section id="export">
      <h2>Export your data</h2>
      <p>Download a ZIP of your journal, habits, My Story, settings, reminders and original media. Sign in, then choose <strong>Export data</strong> (also in Settings → Account). The file is ready to download for seven days.</p>
      <div class="flex flex-wrap gap-2">
        <UButton :to="exportData" color="primary" variant="soft">Export data</UButton>
      </div>
    </section>

    <section id="delete">
      <h2>Delete your account</h2>
      <p>Sign in, then choose <strong>Delete account</strong> (also in Settings → Account) and confirm. This works on the web without installing the app. Access ends immediately, and we delete your journal, habits, My Story, media, exports, reminders and sign-in access. You may want to export your data first.</p>
      <ul>
        <li>Deleting your account does not cancel an App Store or Google Play subscription. Cancel it in your store account settings.</li>
        <li>Deletion ends any Pro access without an automatic refund. See the refund section of the <NuxtLink to="/terms#refunds">Terms of Service</NuxtLink>.</li>
        <li>Some records are kept after deletion where the law requires, such as billing and tax records, and copies held by our providers are removed on their schedules. <NuxtLink to="/privacy#account-data">Details</NuxtLink>.</li>
      </ul>
      <div class="flex flex-wrap gap-2">
        <UButton :to="deleteAccount" color="error" variant="soft">Delete account</UButton>
      </div>
    </section>

    <section id="no-access">
      <h2>If you can't sign in</h2>
      <p>First try resetting your password or signing in with the method you used before (email, Apple or Google). If you still can't get in, email <a :href="deletionMailto">{{ SUPPORT_EMAIL }}</a> from the email address on your account and tell us what you need: access, export or deletion.</p>
      <p>To protect your archive, we verify that the request comes from the account holder before acting on it, usually by confirming through the email address on the account. We will never delete or release an account based on an unverified email alone, and we will never ask for your password or the contents of your journal.</p>
    </section>

    <section id="other-requests">
      <h2>Other requests</h2>
      <p>To access or correct information, object to or restrict processing, withdraw consent, nominate someone to act for you, or raise a complaint, email <a :href="mailto">{{ SUPPORT_EMAIL }}</a>. We respond within the time required by applicable law. You can also complain to your local data protection authority.</p>
    </section>
  </LegalDocument>
</template>
