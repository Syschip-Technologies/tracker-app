<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Privacy Policy · All My Days' })
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
      <h1 class="font-display text-2xl font-semibold tracking-tight mb-4">Privacy Policy</h1>
      <UCard>
        <div class="space-y-4 text-sm leading-relaxed text-muted">
          <p>Effective {{ LEGAL_EFFECTIVE.privacy }}. This policy covers All My Days on the web, Android and iOS, operated by {{ LEGAL_COMPANY.name }} ("we", "us"), Bengaluru, India. For questions or requests, email {{ LEGAL_COMPANY.email }}.</p>
          <p><strong class="text-highlighted">The short version:</strong> your journal, habits, Story and media are yours. We store them to show them back to you, keep them safe and let you export or delete them. We do not sell personal data, show ads, or use your content for advertising or to train AI models. Optional analytics stays off unless you accept it.</p>

          <section id="what-we-collect" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">What we collect</h2>
            <ul class="list-disc space-y-1.5 pl-5">
              <li><strong class="text-highlighted">Account:</strong> your email address, name if you give one, sign-in method (email and password, Google or Apple) and session details. If you use Sign in with Apple, we also keep an Apple token so that deleting your account can disconnect it from your Apple ID.</li>
              <li><strong class="text-highlighted">Your content:</strong> journal entries, moods, habits and check-ins, My Story memories and phases, reminders and settings, and the photos and videos you add. Files keep the information your device put in them, which can include when and where a photo was taken.</li>
              <li><strong class="text-highlighted">Life Setup:</strong> if you use it, the text or recording you provide, your birth date and your Story category names (see below).</li>
              <li><strong class="text-highlighted">Notifications:</strong> a push token for each device, your time zone and your reminder settings.</li>
              <li><strong class="text-highlighted">Purchases:</strong> your plan, subscription status and purchase identifiers. Card and UPI details go to the payment provider and are never seen or stored by us. For web purchases we may also ask for a mobile number (for your bank's renewal notices) and, when you pay in rupees, your State (for GST).</li>
              <li><strong class="text-highlighted">Technical data:</strong> sanitized error reports, security logs, and the IP address and device information that any internet service receives.</li>
            </ul>
            <p>Your journal may include sensitive information, such as about your health or other people. We process it only because you choose to record it, and only to store it, show it to you and keep it safe.</p>
          </section>

          <section id="how-we-use" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">How we use it, and why we may</h2>
            <ul class="list-disc space-y-1.5 pl-5">
              <li>To provide All My Days: storing and syncing your content, sign-in, reminders, export and deletion. We need this to perform our agreement with you.</li>
              <li>To take payments and give you the right plan, and to keep billing records the law requires.</li>
              <li>To keep the service secure and working: preventing abuse and fixing errors. These are our legitimate interests, kept narrow.</li>
              <li>With your consent: optional analytics, Life Setup and push notifications. You can withdraw consent at any time, without affecting what was done before.</li>
              <li>To send account, security and billing emails. We do not send marketing emails.</li>
            </ul>
          </section>

          <section id="life-setup" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Life Setup and Google Gemini</h2>
            <p>When you choose Create draft, the text or recording you provide, your birth date and your enabled Story category names are sent securely to Google's paid Gemini API to suggest memories and phases. Your birth date helps place age-based memories and is not added as a suggested item. Under Google's paid-service terms, Google does not use this material to improve its products; it keeps it for up to 55 days to detect abuse and meet legal obligations.</p>
            <p>All My Days does not save your recording on our servers. Typed source is kept only while needed to resume or process the draft, then removed after successful extraction, discard, expiry or commit. Suggested draft content can be resumed for seven days. Nothing becomes part of My Story until you select it and confirm. You can always add memories yourself instead.</p>
          </section>

          <section id="analytics" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Optional usage analytics</h2>
            <p>Optional usage analytics is off until you choose Accept. If enabled, All My Days sends deliberate, content-free product events to PostHog to understand signup, activation, retention and paid conversion. These events can include a random account or browser identifier, platform, broad outcome and bounded counts or durations. They never include journal text, Story titles or dates, habit names, media, filenames, search terms, private URLs, email addresses, prompts, transcripts or precise location.</p>
            <p>You can change this at any time in Settings → Privacy. Choosing Deny, Not now or turning it off does not affect features or your subscription. Turning it off stops new collection on that device straight away and, once saved, for your account; it cannot recall events already sent. Session recording, autocapture, automatic page views and heatmaps are disabled.</p>
          </section>

          <section id="essential-services" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Who we share it with</h2>
            <p>We share personal data only with the service providers that run All My Days for us, each for a set purpose: hosting, storage and email (Cloudflare), sign-in (Supabase), push notifications (Google Firebase and Apple), AI drafts (Google Gemini, only when you use Life Setup), error reports (Sentry), optional analytics (PostHog) and payments (Apple, Google, Cashfree and RevenueCat). The <NuxtLink to="/subprocessors" class="underline underline-offset-2">Service providers</NuxtLink> page lists each one with what it receives and where. Apple, Google and Cashfree also act on their own account for payments, under their own privacy policies.</p>
            <p>Sentry receives narrowly sanitized error reports. Reports use stable error types, safe route templates and source locations, and may use a random account identifier; request bodies, headers, cookies, query values, journal or Story content, filenames, raw URLs, console output, replays, tracing and profiling are removed or disabled before collection.</p>
            <p>We may also disclose information when the law requires it, to protect people from harm, or as part of a sale or reorganisation of our business, in which case this policy continues to apply to your data.</p>
          </section>

          <section id="transfers" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Where your data is processed</h2>
            <p>We are based in India. Our providers process data in India, the United States and other countries where they operate, which may not offer the same protection as your own. We use providers that commit by contract to protect personal data, including standard contractual clauses where the law requires them.</p>
          </section>

          <section id="retention" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">How long we keep it</h2>
            <ul class="list-disc space-y-1.5 pl-5">
              <li>Your account and content: until you delete them or your account. Deleted data can remain in our database's recovery copies for up to 30 days.</li>
              <li>Exports: available for seven days after they are ready.</li>
              <li>Life Setup drafts: up to seven days; your recording is not stored by us.</li>
              <li>Billing records: as long as tax and accounting law requires (in India, up to eight years), with your account details removed after you delete your account.</li>
              <li>Server request logs: seven days. Sign-in security logs: up to 90 days.</li>
              <li>Error reports: up to 90 days. Optional analytics: up to one year.</li>
              <li>Support emails: as long as needed to handle your request and keep a record of it.</li>
            </ul>
          </section>

          <section id="account-data" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Your data and account</h2>
            <p>You can request a portable ZIP of your saved journal, habits, My Story, settings, reminders and original media from Your data and account. Export files are private, require authentication, and stop being available seven days after they are prepared.</p>
            <p>Original media can contain metadata that was present in the file supplied by your device. Older uploads may reflect conversion performed by an earlier version of All My Days; metadata or source formats removed by that conversion cannot be recreated.</p>
            <p>After verified final confirmation, account access is disabled immediately while All My Days deletes app data, private media and exports, authentication access, and app-side billing associations. App Store and Google Play subscriptions are cancelled in the store, not by deleting your account. Short-lived deletion checkpoints are retained only to finish cleanup and block delayed writes.</p>
            <p>Copies held by providers under their own retention rules (payment records, backups, error reports and analytics) are removed on their schedules. A restricted note containing only your random account identifier is kept so we can ask PostHog and Sentry to erase your data, which we aim to do within 30 days.</p>
          </section>

          <section id="your-rights" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Your rights</h2>
            <p>Depending on where you live, you can ask to access, correct, export or delete your personal data, to restrict or object to how we use it, and to withdraw consent. Most of this you can do yourself in the app; <NuxtLink to="/privacy/choices" class="underline underline-offset-2">Your privacy choices</NuxtLink> explains how, including what to do if you cannot sign in. We will check that a request comes from the account owner before acting on it, and reply within one month. You can also complain to your local data protection authority.</p>
          </section>

          <section id="on-device" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Cookies and storage on your device</h2>
            <p>All My Days stores what it needs on your device to work: your sign-in session (in secure storage in the apps), preferences, your analytics choice and temporary files such as recordings before upload. Analytics storage is used only after you accept it. We do not use advertising cookies or trackers. Signing out removes your session from that device; files you have downloaded, such as exports, stay where you saved them.</p>
          </section>

          <section id="security" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Security</h2>
            <p>Data is encrypted in transit and stored with providers that encrypt it at rest. Access is limited to what is needed to run and support the service. All My Days is not end-to-end encrypted, so our systems can technically read your content; we access it only to keep the service running, to help you when you ask, or where the law requires. No system is perfectly secure; if a breach affects you, we will tell you as the law requires.</p>
          </section>

          <section id="children" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Children</h2>
            <p>All My Days is for adults aged 18 and over. We do not knowingly collect data from children. If you believe a child has created an account, contact us and we will delete it.</p>
          </section>

          <section id="changes" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Changes to this policy</h2>
            <p>We will update the effective date when this policy changes, and tell you by email or in the app before a material change takes effect.</p>
          </section>

          <section id="contact" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Contact</h2>
            <p>Email {{ LEGAL_COMPANY.email }} with any privacy question or request. We acknowledge complaints within 48 hours and aim to resolve them within one month.</p>
            <p class="text-xs">{{ LEGAL_COMPANY.name }}, CIN {{ LEGAL_COMPANY.cin }}, {{ LEGAL_COMPANY.address }}. Grievance officer: {{ LEGAL_COMPANY.grievanceOfficer }}, {{ LEGAL_COMPANY.email }}.</p>
          </section>
        </div>
      </UCard>
      </div>
    </div>
  </section>
</template>
