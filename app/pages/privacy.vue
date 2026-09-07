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
          <p>This is a product privacy summary and should be read alongside the finalized legal policy. We store the information needed to provide All My Days.</p>
          <section id="life-setup" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Life Setup and Google Gemini</h2>
            <p>When you choose Create draft, the text or recording you provide and your enabled Story category labels are sent securely to Google's paid Gemini API to suggest memories and phases. Google processes that material under its Gemini API terms and privacy commitments; provider-side processing is not the same as zero retention.</p>
            <p>All My Days does not save your recording on our servers. Typed source is kept only while needed to resume or process the draft, then removed after successful extraction, discard, expiry, or commit. Suggested draft content can be resumed for seven days. Nothing becomes part of My Story until you select it and confirm.</p>
            <p>Optional provider request logging and data sharing are disabled. Product analytics may record safe operational facts such as input mode, proposal counts, broad processing-time buckets, and outcome codes. Analytics never includes your text, audio, transcript, titles, dates, categories, filenames, source references, or birth date; session recording and autocapture remain disabled.</p>
          </section>
        </div>
      </UCard>
      </div>
    </div>
  </section>
</template>
