<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })
usePublicPageSeo({
  path: '/privacy',
  title: 'Privacy Policy · All My Days',
  description: 'What All My Days collects, why, who processes it, how long it is kept, and how to export or delete your data.'
})

// Sections in reading order; ids are published anchors (the app and the stores link to them; /delete-account
// redirects to #delete-account).
const s = {
  whatWeCollect: { id: 'what-we-collect', title: 'What we collect' },
  howWeUse: { id: 'how-we-use', title: 'How we use it, and why we may' },
  lifeSetup: { id: 'life-setup', title: 'Life Setup and Google Gemini' },
  analytics: { id: 'analytics', title: 'Optional usage analytics' },
  essentialServices: { id: 'essential-services', title: 'Who we share it with' },
  serviceProviders: { id: 'service-providers', title: 'Service providers' },
  transfers: { id: 'transfers', title: 'Where your data is processed' },
  retention: { id: 'retention', title: 'How long we keep it' },
  accountData: { id: 'account-data', title: 'Your data and account' },
  yourRights: { id: 'your-rights', title: 'Your rights' },
  yourChoices: { id: 'your-choices', title: 'Your choices' },
  onDevice: { id: 'on-device', title: 'Cookies and storage on your device' },
  security: { id: 'security', title: 'Security' },
  children: { id: 'children', title: 'Children' },
  changes: { id: 'changes', title: 'Changes to this policy' },
  contact: { id: 'contact', title: 'Contact' }
}
const sections = Object.values(s)

// Keep in step with docs/legal-launch.md; add a provider here before it receives personal data.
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
    location: 'India.',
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
    name: 'Google Forms',
    purpose: 'The feedback form behind the app\'s Feedback button, if you choose to use it.',
    data: 'What you write in the form, your name if you add it, and the app version, platform and screen it was opened from.',
    location: 'Google\'s own locations.',
    link: 'https://policies.google.com/privacy'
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
  <LegalDocument title="Privacy" accent="Policy." kicker="Your data" :sections="sections">
    <template #lede>
      Your journal, habits, Story and media are yours. We store them to show them back to you, keep them safe and let you export or delete them. We don't sell your personal data or use your content for advertising or to train AI models. Optional analytics stays off unless you accept it.
    </template>

    <p>This policy covers All My Days on the web, Android and iOS, operated by {{ LEGAL_COMPANY.name }} ("we", "us"), Bengaluru, India, which is the controller of your personal data. For questions or requests, email {{ LEGAL_COMPANY.email }}.</p>
    <LegalSection v-bind="s.whatWeCollect">
      <ul>
        <li><strong>Account:</strong> your email address, name if you give one, sign-in method (email and password, Google or Apple) and session details. If you use Sign in with Apple, we also keep an Apple token so that deleting your account can disconnect it from your Apple ID.</li>
        <li><strong>Your content:</strong> journal entries, moods, habits and check-ins, My Story memories and phases, reminders and settings, and the photos and videos you add. Files keep the information your device put in them, which can include when and where a photo was taken.</li>
        <li><strong>Life Setup:</strong> if you use it, the text or recording you provide, your birth date and your Story category names (see below).</li>
        <li><strong>Notifications:</strong> a push token for each device, your time zone and your reminder settings.</li>
        <li><strong>Purchases:</strong> your plan, subscription status and purchase identifiers. Payment credentials such as card numbers and UPI details are handled by the payment provider; we don't store them. For web purchases we also record your billing country, your State when you pay in rupees (for GST), the country inferred from your IP address, and a mobile number where the payment provider needs one for renewal notices.</li>
        <li><strong>Technical data:</strong> sanitized error reports, security logs, and the IP address and device information that any internet service receives.</li>
      </ul>
      <p>Your content may contain sensitive information, including health information and information about other people. We process it to provide the features you use, including storage, display, reminders and exports, and AI suggestions when you request them. An email address and password (or a Google or Apple sign-in) are needed to create an account; everything else is up to you.</p>
    </LegalSection>

    <LegalSection v-bind="s.howWeUse">
      <ul>
        <li>To provide All My Days: storing and syncing your content, sign-in, reminders, export, deletion and managing your subscription. We need this to perform our agreement with you.</li>
        <li>To keep the billing and tax records the law requires (legal obligation).</li>
        <li>To keep the service secure and working: preventing abuse and fixing errors. These are our legitimate interests, kept narrow.</li>
        <li>To understand which of our pages and links bring people to All My Days: daily visit and sign-up totals (see <a href="#analytics">Visit and sign-up totals</a>). This is our legitimate interest, kept narrow.</li>
        <li>With your consent: optional analytics, Life Setup and push notifications. You can withdraw consent at any time, without affecting what was done before.</li>
        <li>To send account, security, billing, support and important service or legal notices, and occasional news about All My Days. You can unsubscribe from news emails at any time; where the law requires your consent first, we ask for it.</li>
      </ul>
    </LegalSection>

    <LegalSection v-bind="s.lifeSetup">
      <p>When you choose Create draft, the text or recording you provide, your birth date and your enabled Story category names are sent securely to Google's paid Gemini API to suggest memories and phases. Your birth date helps interpret age-based memories; the AI is instructed not to suggest a birth event unless you mention it. Under Google's current paid-service terms, Google does not use this material to improve its products and keeps it only for a limited period (currently up to 55 days) to detect abuse and meet legal obligations.</p>
      <p>All My Days does not save your recording on our servers. Typed source is kept only while needed to resume or process the draft, then removed after successful extraction, discard, expiry or commit. Suggested draft content can be resumed for seven days. Nothing becomes part of My Story until you select it and confirm. You can always add memories yourself instead.</p>
    </LegalSection>

    <LegalSection v-bind="s.analytics">
      <p>Optional usage analytics is off until you choose Accept. If enabled, All My Days sends deliberate, content-free product events to PostHog to understand signup, activation, retention and paid conversion. These events can include a random account or browser identifier, platform, how you found us, your plan and subscription events, notification interactions, broad outcomes and bounded counts or durations. They are designed to exclude journal text, Story titles or dates, habit names, media, uploaded-file names, search terms, private URLs, email addresses, prompts, transcripts or precise location.</p>
      <p>You can change this at any time in Settings → Privacy. Choosing Deny, Not now or turning it off does not affect features or your subscription. Turning it off stops new collection on that device straight away and, once saved, for your account; it cannot recall events already sent. Session recording, autocapture, automatic page views and heatmaps are disabled.</p>
      <p><strong>Visit and sign-up totals.</strong> Separately from optional analytics, and without cookies or anything stored on your device, our server counts arrivals from outside the site on the first page people land on (the home, pricing, comparison and guide pages) and completed web sign-ups, in daily totals. Each total is broken down only by that page and its version, for sign-ups the page and button used, and where the visit came from: the campaign code in the link (such as a creator's or an ad's) or the website that linked to us. To count a sign-up only once, we keep a marker on your account that holds nothing else; it is deleted with your account. The totals contain no account identifiers, IP addresses or device details, and we don't use them to identify anyone.</p>
    </LegalSection>

    <LegalSection v-bind="s.essentialServices">
      <p>The service providers that run All My Days for us receive personal data, each for a set purpose: hosting, storage and app email (Cloudflare), sign-in (Supabase), encrypted backups (Backblaze), push notifications (Google Firebase and Apple), AI drafts (Google Gemini, only when you use Life Setup), error reports (Sentry), optional analytics (PostHog), support email (Purelymail), the optional feedback form (Google Forms) and payments (Apple, Google, Razorpay and RevenueCat). <a href="#service-providers">Service providers</a>, below, lists each one with what it receives and where. Apple, Google and Razorpay also act on their own account for payments, under their own privacy policies.</p>
      <p>Sentry receives narrowly sanitized error reports. Reports use stable error types, safe route templates and source locations, and may use a random account identifier; request bodies, headers, cookies, query values, journal or Story content, uploaded-file names, raw URLs, console output, replays, tracing and profiling are designed to be removed or disabled before anything is sent to Sentry.</p>
      <p>We may also disclose information when the law requires it, to protect people from harm, or as part of a sale or reorganisation of our business, in which case this policy continues to apply to your data.</p>
    </LegalSection>

    <LegalSection v-bind="s.serviceProviders">
      <p>These companies help us run All My Days. Each receives only what it needs for the purpose shown.</p>
      <ul>
        <li v-for="provider in providers" :key="provider.name">
          <strong>{{ provider.name }}.</strong> {{ provider.purpose }} Receives: {{ provider.data }} Where: {{ provider.location }} <a :href="provider.link" target="_blank" rel="noopener">Privacy details</a>
        </li>
      </ul>
    </LegalSection>

    <LegalSection v-bind="s.transfers">
      <p>We are based in India. Our providers process data in India, the United States and other countries where they operate, which may not offer the same protection as your own. Each provider processes it under its data processing terms with us; where the law requires a transfer safeguard, such as standard contractual clauses, we rely on the one in those terms. Email us for details of the safeguard that applies.</p>
    </LegalSection>

    <LegalSection v-bind="s.retention">
      <ul>
        <li>Your account and content: until you delete them or your account. Deleted data can remain in our encrypted recovery copies for about 30 days.</li>
        <li>Exports: available for seven days after they are ready.</li>
        <li>Life Setup: unfinished drafts are available for seven days from creation and then cleared by scheduled cleanup; limited processing details and completion receipts can remain longer for reliability. Your recording is not stored by us.</li>
        <li>Billing records: as long as tax and accounting law requires, with your account details removed after you delete your account.</li>
        <li>Server request logs: seven days. Sign-in security logs: up to 90 days.</li>
        <li>Error reports: up to 90 days. Optional analytics: up to one year.</li>
        <li>Support emails: as long as needed to handle your request and keep a record of it.</li>
      </ul>
    </LegalSection>

    <LegalSection v-bind="s.accountData">
      <p>You can request a portable ZIP of your saved journal, habits, My Story, settings, reminders and original media from Your data and account. Export files are private, require authentication, and stop being available seven days after they are prepared.</p>
      <p>Original media can contain metadata that was present in the file supplied by your device. Older uploads may reflect conversion performed by an earlier version of All My Days; metadata or source formats removed by that conversion cannot be recreated.</p>
      <p>After verified final confirmation, account access is disabled immediately while All My Days deletes app data, private media and exports, authentication access, and app-side billing associations. App Store and Google Play subscriptions are cancelled in the store, not by deleting your account. Short-lived deletion checkpoints are retained only to finish cleanup and block delayed writes.</p>
      <p>After deletion, a few things work differently. Error reports and analytics held by Sentry and PostHog are erased on our request: a restricted note with your random account identifier and the timestamps and status needed to track it is kept until that is done, which we aim to finish within 30 days. Database recovery copies expire within 30 days. Payment providers keep their own payment records under their legal duties, and some billing cleanup waits until any open subscription period has settled.</p>
    </LegalSection>

    <LegalSection v-bind="s.yourRights">
      <p>Depending on where you live, you can ask to access, correct, export or delete your personal data, to restrict or object to how we use it, and to withdraw consent. You can edit, export and delete your content in the app; contact us for other rights requests. <a href="#your-choices">Your choices</a>, below, explains how, including what to do if you cannot sign in. We check that a request comes from the account owner, proportionately, and can verify you another way if you no longer have access to your email. We respond without undue delay and normally within one month; where the law allows an extension, we explain why and the new deadline within that month. You can also complain to your data protection authority, such as the Information Commissioner's Office in the UK or the supervisory authority where you live in the EU.</p>
    </LegalSection>

    <LegalSection v-bind="s.yourChoices">
      <p>Everything below works from the app or from <NuxtLink to="/app">allmydays.co</NuxtLink> in a browser; you do not need to install anything. If you cannot sign in, email {{ LEGAL_COMPANY.email }}.</p>
      <p>Optional usage analytics and AI drafts in Life Setup are off unless you choose them; see <a href="#analytics">Optional usage analytics</a> and <a href="#life-setup">Life Setup</a> above for how to turn them off.</p>
      <h3 id="export">Get a copy of your data</h3>
      <p>In the app, open Settings → Account → Export data. On the web, sign in and open <NuxtLink to="/app/settings/data">Your data and account</NuxtLink>. You get a ZIP with your journal, habits, My Story, settings, reminders and original media. The download stays available for seven days.</p>
      <h3 id="delete-account">Delete your account</h3>
      <p>In the app, open Settings → Account → Delete account. On the web, sign in and open <NuxtLink to="/app/settings/data">Your data and account</NuxtLink>. You confirm with a code sent to your email, or by signing in again with Apple or Google. Access ends straight away, and your content, media, exports and sign-in are then deleted. Payment records the law requires us to keep, and provider copies on their own schedules, are removed later, as <a href="#account-data">Your data and account</a> explains.</p>
      <p>If you subscribe through the App Store or Google Play, cancel the subscription in the store first; deleting your account does not cancel it. A web subscription stops renewing when you delete your account.</p>
      <p><strong>Cannot sign in?</strong> Email {{ LEGAL_COMPANY.email }}, ideally from your account's email address, and tell us what you need. We confirm the request comes from the account owner before deleting anything, and can verify you another way if you no longer have that inbox. We respond without undue delay and normally within one month.</p>
      <h3 id="notifications">Notifications and email</h3>
      <p>Turn reminders off in Settings → Notifications, or turn off notifications for All My Days in your phone's settings. Every news email has an unsubscribe link; account, security, billing and legal emails still reach you because the service depends on them.</p>
      <h3 id="other-requests">Corrections and other requests</h3>
      <p>You can edit your content and name in the app. For anything else, such as access to the personal data we hold about you, an objection, or a complaint, email {{ LEGAL_COMPANY.email }}. We acknowledge complaints within 48 hours and redress them within one month of receipt. Grievance officer: {{ LEGAL_COMPANY.grievanceOfficer }}.</p>
    </LegalSection>

    <LegalSection v-bind="s.onDevice">
      <p>All My Days stores what it needs on your device to work: your sign-in session (in secure storage in the apps), preferences, your analytics choice and temporary files such as recordings before upload. Analytics storage is used only after you accept it. We do not use advertising cookies or trackers. Signing out removes your session from that device; files you have downloaded, such as exports, stay where you saved them.</p>
    </LegalSection>

    <LegalSection v-bind="s.security">
      <p>Data is encrypted in transit and stored with providers that encrypt it at rest. Access is limited to what is needed to run and support the service: we access your content only to keep the service running, to help you when you ask, or where the law requires. No system is perfectly secure; if a breach affects you, we will tell you as the law requires.</p>
    </LegalSection>

    <LegalSection v-bind="s.children">
      <p>Our Terms require users to be at least 18. If you believe an account belongs to someone under 18, contact us. We investigate reports and close confirmed ineligible accounts, deleting their personal data except where retention is legally required.</p>
    </LegalSection>

    <LegalSection v-bind="s.changes">
      <p>We will update the effective date when this policy changes, and let you know of material changes, for example by email or in the app.</p>
      <p>This version took effect on {{ LEGAL_EFFECTIVE.privacy }}.</p>
    </LegalSection>

    <LegalSection v-bind="s.contact">
      <p>Email {{ LEGAL_COMPANY.email }} with any privacy question or request. We acknowledge complaints within 48 hours and redress them within one month of receipt.</p>
      <p class="legal-fine">{{ LEGAL_COMPANY.name }}, CIN {{ LEGAL_COMPANY.cin }}, {{ LEGAL_COMPANY.address }}. Grievance officer: {{ LEGAL_COMPANY.grievanceOfficer }}, {{ LEGAL_COMPANY.email }}.</p>
    </LegalSection>
  </LegalDocument>
</template>
