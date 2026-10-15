<!--
  Internal drafting notes (T0040, not shown to visitors). Before production, counsel review and owner verification of:
  - Registered company name spelling and CIN; whether website identity/address disclosure is legally required (no postal address is published by owner decision).
  - Provider processing regions and transfer safeguards/DPAs (Cloudflare, Supabase region, PostHog host, Sentry region, Gemini).
  - Actual provider retention (Supabase auth/backup logs, D1/R2 recovery windows, Sentry/PostHog event retention, RevenueCat/Cashfree/store records, mailbox).
  - Gemini paid-project status, optional logging/data sharing off; only then add the paid-service no-training statement.
  - Lawful bases for sensitive journal content (GDPR Art. 9, DPDP), EU/UK representative need, grievance-officer requirements.
  Anchors #analytics, #essential-services, #life-setup and #account-data are link targets; keep them.
-->
<script setup lang="ts">
import { SUPPORT_EMAIL } from '~/utils/legalDocuments'

definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Privacy Policy · All My Days', description: 'How All My Days collects, uses, shares and protects your information.' })
const mailto = `mailto:${SUPPORT_EMAIL}`
</script>

<template>
  <LegalDocument current="privacy" title="Privacy Policy" effective="15 October 2026" version="1.0">
    <section id="who-we-are">
      <h2>Who we are</h2>
      <p>All My Days is a private archive for journaling, habits and your life story, available on the web, Android and iOS. It is operated by Syschip Technologie Private Limited, a company in Karnataka, India ("we", "us"). This policy explains what information we handle, why, who helps us, and the choices you have. It applies to all versions of the app and to allmydays.co.</p>
      <p>Questions or requests: <a :href="mailto">{{ SUPPORT_EMAIL }}</a>.</p>
    </section>

    <section id="summary">
      <h2>The short version</h2>
      <ul>
        <li>Your journal, habits, My Story and media are yours. We do not sell personal information and we do not use your content for advertising.</li>
        <li>Your content is stored on our servers so it can sync and be backed up. It is protected by access controls, but it is not end-to-end encrypted, so it is not technically impossible for us to access it. We access it only when needed to run, secure or support the service, or when the law requires.</li>
        <li>Optional usage analytics stays off unless you choose Accept, and never includes your content.</li>
        <li>Life Setup sends what you share to Google Gemini only after you agree in the app.</li>
        <li>You can export your data or delete your account at any time. See <NuxtLink to="/privacy/choices">Privacy choices</NuxtLink>.</li>
      </ul>
    </section>

    <section id="information">
      <h2>Information we handle</h2>
      <ul>
        <li><strong>Account:</strong> your email address, display name, sign-in method (including an identifier from Sign in with Apple or Google if you use them) and session information.</li>
        <li><strong>Your content:</strong> journal entries, statuses and tags, habits and their logs, My Story memories, phases and plans, Story categories, your birth date and life span setting, reminders and app preferences.</li>
        <li><strong>Photos and videos:</strong> only the files you choose to add, including information already embedded in a file by your device, such as the time it was taken or its location. We do not access the rest of your photo library.</li>
        <li><strong>Life Setup:</strong> the text or recording you share, as described in <a href="#life-setup">Life Setup and Google Gemini</a>.</li>
        <li><strong>Purchases:</strong> your plan, subscription status and renewal dates, payment history and provider identifiers. For web purchases we also handle your billing country and, in India, your State and any phone number you provide, for tax and payment processing. Card and bank details are entered with the payment provider or app store and are not stored by us.</li>
        <li><strong>Notifications:</strong> a push notification token for each device where you allow notifications, your time zone and your reminder settings.</li>
        <li><strong>Diagnostics and security:</strong> sanitized error reports and service logs. Like any online service, our infrastructure providers see network information such as IP addresses when your device connects.</li>
        <li><strong>Optional usage analytics:</strong> only if you choose Accept, as described below.</li>
        <li><strong>Support:</strong> messages you send us and our replies.</li>
      </ul>
      <p>Journals can contain sensitive information, including about your health, beliefs or relationships, and about other people. You decide what to write. We process it only to provide the service to you.</p>
    </section>

    <section id="use">
      <h2>How we use information</h2>
      <ul>
        <li>To provide All My Days: store, sync, display, back up, export and delete your content across your devices.</li>
        <li>To send the reminders and notifications you turn on, and service emails such as sign-in links and account notices.</li>
        <li>To process subscriptions, apply plan limits, handle refunds and keep required billing records.</li>
        <li>To keep the service secure and reliable: prevent abuse, investigate errors and protect accounts.</li>
        <li>To create Life Setup drafts when you ask for one.</li>
        <li>To understand how the product is used, only if you accept optional analytics.</li>
        <li>To answer support requests and meet legal obligations.</li>
      </ul>
      <p>We do not use your content to train AI models and we do not build advertising profiles.</p>
    </section>

    <section id="legal-bases">
      <h2>Legal bases</h2>
      <p>Where the law requires a legal basis, we rely on: performing our contract with you (providing the app and the features you use); your consent (optional analytics, sending Life Setup material to Google Gemini, and push notifications), which you can withdraw at any time without affecting earlier processing; our legitimate interests in keeping the service secure and working, balanced against your rights; and compliance with legal obligations such as tax and accounting rules. Where you choose to record sensitive information in your archive, we process it only to provide the service you asked for.</p>
    </section>

    <section id="analytics">
      <h2>Optional usage analytics</h2>
      <p>After you sign in, the app asks whether you want to share basic usage data. Choosing <strong>Accept</strong> turns optional analytics on. Choosing <strong>Deny</strong> keeps it off. <strong>Not now</strong> postpones the question and keeps analytics off; after you choose Not now three times, it is recorded as Deny. Nothing is collected for optional analytics before you choose Accept.</p>
      <p>If you accept, All My Days sends deliberate, content-free product events to PostHog to understand signup, activation, retention and paid conversion. These events can include an opaque account or browser identifier, platform, broad outcomes, bounded counts or durations, and a coarse campaign source from the link that brought you to the app. They never include journal text, Story titles or dates, habit names, media, filenames, search terms, private URLs, email addresses, prompts, transcripts or precise location. Session recording, autocapture, automatic pageviews, heatmaps, surveys and advertising identifiers are disabled.</p>
      <p>You can change this at any time in Settings → Privacy → Optional usage analytics. Turning it off stops new collection on that device immediately and, once saved, stops queued events for your account; it cannot recall an event that was already delivered. Your choice does not affect core features or your subscription.</p>
    </section>

    <section id="life-setup">
      <h2>Life Setup and Google Gemini</h2>
      <p>Life Setup can turn a written or spoken overview of your life into suggested memories and phases. Before anything is sent, the app tells you what will be shared and asks you to choose <strong>Send to Google and create draft</strong>. You can always add memories manually instead.</p>
      <p>When you agree, the text or recording you provide, your birth date and your enabled Story category labels are sent securely to Google's Gemini API to generate suggestions. Your birth date helps place age-based memories and is not added as a suggested item. Google processes this information under its Gemini API terms and may retain it for safety and legal purposes; this is not zero retention.</p>
      <p>We do not store your recording on our servers. Typed text is kept only while needed to resume or process the draft, then removed after successful processing, discard, expiry or confirmation. A draft can be resumed for seven days. Nothing becomes part of My Story until you select items and confirm.</p>
      <p>If you accepted optional analytics, it may record operational facts such as input mode, number of suggestions, broad processing time and outcome. It never includes your text, audio, transcript, titles, dates, categories or birth date.</p>
    </section>

    <section id="essential-services">
      <h2>Essential services and diagnostics</h2>
      <p>Hosting, storage, email delivery and sign-in rely on Cloudflare and Supabase. Subscriptions use RevenueCat together with the App Store, Google Play or Cashfree (for web payments), depending on where you buy. Push notifications are delivered through Firebase Cloud Messaging and Apple's push service. These essential services keep working whether or not you accept optional analytics. The full list is on <NuxtLink to="/subprocessors">Service providers</NuxtLink>.</p>
      <p>Sentry receives narrowly sanitized error reports so we can fix failures. Reports use error types, route templates and source locations, and may include an opaque account identifier. Request bodies, headers, cookies, query values, journal or Story content, filenames, raw URLs, console output, session replay, tracing and profiling are removed or disabled before collection.</p>
    </section>

    <section id="sharing">
      <h2>When information is shared</h2>
      <ul>
        <li><strong>Service providers</strong> that host, store, deliver or process information for us under contract, only as needed for the services they provide.</li>
        <li><strong>Payment and app store providers</strong> (Apple, Google Play and Cashfree) that process your purchase. They also act under their own terms and privacy policies.</li>
        <li><strong>Google Gemini</strong>, only for Life Setup and only after you agree.</li>
        <li><strong>Legal reasons:</strong> when required by law or valid legal process, or to protect the rights, safety and security of users, the public or the service.</li>
        <li><strong>Business changes:</strong> if the service is reorganised, merged or transferred, subject to this policy or notice to you.</li>
      </ul>
      <p>We do not sell personal information or share it for cross-context behavioural advertising.</p>
    </section>

    <section id="device-storage">
      <h2>Cookies and storage on your device</h2>
      <p>We use cookies and similar device storage that are needed to run the app: keeping you signed in, remembering your theme and display preferences, saving your analytics choice, and holding temporary recordings, drafts and downloads. If you accept optional analytics, the analytics library also stores an identifier on your device. A coarse campaign source from the link you arrived on may be kept on your device for up to 30 days and is sent only if you accept analytics. We do not use advertising cookies.</p>
      <p>Signing out removes your session from the device. Files you download, such as exports, remain on your device until you delete them.</p>
    </section>

    <section id="retention">
      <h2>How long we keep information</h2>
      <ul>
        <li>Your content and account information are kept while your account exists, until you delete them or delete your account.</li>
        <li>Life Setup drafts expire after seven days; prepared exports can be downloaded for seven days.</li>
        <li>Records needed to finish an account deletion are kept briefly and then removed.</li>
        <li>Backups and service logs are kept for limited periods and are overwritten on the providers' schedules.</li>
        <li>Billing and tax records are kept for as long as the law requires, which can be after your account is deleted.</li>
        <li>Information held by a provider is kept for as long as that provider's own retention policy or settings require.</li>
      </ul>
    </section>

    <section id="account-data">
      <h2>Your data and account</h2>
      <p>You can request a portable ZIP of your saved journal, habits, My Story, settings, reminders and original media from Settings → Account → Export data. Export files are private, require you to be signed in, and stop being available seven days after they are prepared.</p>
      <p>Original media can contain metadata that was present in the file supplied by your device. Older uploads may reflect conversion performed by an earlier version of All My Days; metadata or source formats removed by that conversion cannot be recreated.</p>
      <p>After you confirm deletion, account access is disabled immediately while All My Days deletes app data, private media and exports, sign-in access and app-side billing links. Deleting your account does not cancel an App Store or Google Play subscription; cancel it with the store. Short-lived deletion checkpoints are kept only to finish cleanup and block delayed writes, then removed.</p>
      <p>Copies already held by payment providers, in backups, or in error reporting and analytics are deleted according to those providers' processes and retention schedules, so deletion there is not always immediate. We keep a restricted record containing only an opaque account identifier so we can request erasure from analytics and error-reporting providers. We never send export contents or verification secrets to analytics or error reporting.</p>
    </section>

    <section id="security">
      <h2>Security</h2>
      <p>We use encryption in transit, private storage, access controls, abuse limits and sanitized diagnostics to protect your information. No system is perfectly secure. Please use a strong, unique password or a trusted sign-in provider, and tell us at <a :href="mailto">{{ SUPPORT_EMAIL }}</a> if you suspect misuse of your account.</p>
    </section>

    <section id="transfers">
      <h2>International processing</h2>
      <p>We are based in India and our service providers operate in several countries, so your information may be processed outside the country where you live. Where the law requires it, we rely on appropriate safeguards for these transfers, such as contractual commitments from our providers.</p>
    </section>

    <section id="rights">
      <h2>Your rights</h2>
      <p>Depending on where you live, you may have the right to access, correct, export or delete your personal information; to withdraw consent; to object to or restrict certain processing; to nominate someone to exercise your rights if you die or become incapacitated; and to complain to a data protection authority. Many of these are available directly in the app. For anything else, see <NuxtLink to="/privacy/choices">Privacy choices</NuxtLink> or email <a :href="mailto">{{ SUPPORT_EMAIL }}</a>. We will verify that the request comes from the account holder before acting on it and respond within the time required by applicable law.</p>
    </section>

    <section id="children">
      <h2>Age</h2>
      <p>All My Days is intended for people aged 18 and over. If you believe someone younger has given us personal information, contact us and we will take appropriate steps.</p>
    </section>

    <section id="changes">
      <h2>Changes to this policy</h2>
      <p>We will update this policy when our practices change and show the new effective date above. If a change is material, we will tell you in the app or by email before it takes effect.</p>
    </section>

    <section id="contact">
      <h2>Contact and grievances</h2>
      <p>For privacy questions, requests or complaints, email <a :href="mailto">{{ SUPPORT_EMAIL }}</a>. Syschip Technologie Private Limited, Karnataka, India, is responsible for your personal information in All My Days.</p>
    </section>
  </LegalDocument>
</template>
