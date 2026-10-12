<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true })
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
      <h1 class="font-display text-2xl font-semibold tracking-tight mb-4">Privacy Policy</h1>
      <UCard>
        <div class="space-y-4 text-sm leading-relaxed text-muted">
          <p>This is a product privacy summary and should be read alongside the finalized legal policy. We store the information needed to provide All My Days. We do not sell personal data or use journal, habit, Story, or media content for advertising.</p>
          <section id="analytics" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Optional usage analytics</h2>
            <p>Optional usage analytics is off until you choose Allow. If enabled, All My Days sends deliberate, content-free product events to PostHog to understand signup, activation, retention, and paid conversion. These events can include an opaque account or browser identifier, platform, broad outcome and bounded counts or durations. They do not include journal text, Story titles or dates, habit names, media, filenames, search terms, private URLs, email addresses, prompts, transcripts, or precise location.</p>
            <p>You can change Optional usage analytics at any time in settings. Choosing Not now or turning it off does not affect core features or your subscription. Turning it off immediately stops new collection on that device and, once saved, suppresses queued server events for the account; it cannot recall an event already delivered. Session recording, autocapture, automatic pageviews, heatmaps, console/error capture, performance tracing, surveys, and advertising identifiers remain disabled.</p>
          </section>
          <section id="essential-services" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Essential services and diagnostics</h2>
            <p>Authentication, private storage and delivery use Supabase and Cloudflare. Payments and subscription access use Apple, Google, Cashfree, and RevenueCat as applicable. These essential security, billing, export/deletion, and notification records continue to work when optional analytics is off.</p>
            <p>Sentry receives narrowly sanitized error reports needed to diagnose failures. Reports use stable error types, safe route templates and source locations, and may use an opaque account identifier; request bodies, headers, cookies, query values, journal or Story content, filenames, raw URLs, console output, replay, tracing, and profiling are removed or disabled before collection.</p>
          </section>
          <section id="life-setup" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Life Setup and Google Gemini</h2>
            <p>When you choose Create draft, the text or recording you provide, your birth date, and your enabled Story category labels are sent securely to Google's paid Gemini API to suggest memories and phases. Your birth date helps place age-based memories and is not added as a suggested item. Google processes that material under its Gemini API terms and privacy commitments; provider-side processing is not the same as zero retention.</p>
            <p>All My Days does not save your recording on our servers. Typed source is kept only while needed to resume or process the draft, then removed after successful extraction, discard, expiry, or commit. Suggested draft content can be resumed for seven days. Nothing becomes part of My Story until you select it and confirm.</p>
            <p>Optional provider request logging and data sharing are disabled. Product analytics may record safe operational facts such as input mode, proposal counts, broad processing-time buckets, and outcome codes. Analytics never includes your text, audio, transcript, titles, dates, categories, filenames, source references, or birth date; session recording and autocapture remain disabled.</p>
          </section>
          <section id="account-data" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Your data and account</h2>
            <p>You can request a portable ZIP of your saved journal, habits, My Story, settings, reminders, and original media from Your data and account. Export files are private, require authentication, and stop being available seven days after they are prepared.</p>
            <p>Original media can contain metadata that was present in the file supplied by your device. Older uploads may reflect conversion performed by an earlier version of All My Days; metadata or source formats removed by that conversion cannot be recreated.</p>
            <p>After verified final confirmation, account access is disabled immediately while All My Days deletes app data, private media and exports, authentication access, and app-side billing associations. Store subscription cancellation is managed separately by Apple, Google, or the web billing provider. Short-lived deletion checkpoints are retained only to finish cleanup and block delayed writes, then removed.</p>
            <p>Deletion of historical records already held under the separate retention policies of payment providers, backups, Sentry, or PostHog depends on those providers and the finalized legal retention policy. A restricted handoff containing only your opaque account identifier is retained to complete manual PostHog/Sentry erasure follow-up, targeted within 30 days; this means provider erasure is not necessarily immediate. All My Days does not send export contents or verification secrets to product analytics or error reporting.</p>
          </section>
        </div>
      </UCard>
      </div>
    </div>
  </section>
</template>
