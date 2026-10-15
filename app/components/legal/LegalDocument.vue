<!--
  Invariants:
  Shared frame for the public legal pages (/privacy, /privacy/choices, /subprocessors, /terms); each page uses the landing layout with SSR and must load signed out.
  Copy is static, version-controlled Vue: no CMS/Markdown, and no current-time, random or browser values in render. Each page passes its own effective date and version.
  Bodies are plain semantic <section id> / h2 / h3 / p / ul; section ids are link targets (e.g. /privacy#analytics) and must stay stable. Unverified facts stay out of visible copy.
-->
<script setup lang="ts">
import { LEGAL_DOCUMENTS, type LegalDocumentId } from '~/utils/legalDocuments'

defineProps<{
  current: LegalDocumentId
  title: string
  effective: string
  version: string
}>()
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <article class="max-w-3xl">
        <header class="mb-4 space-y-1">
          <h1 class="font-display text-2xl font-semibold tracking-tight">{{ title }}</h1>
          <p class="text-xs text-muted">Effective {{ effective }} · Version {{ version }}</p>
        </header>
        <UCard>
          <div class="legal-prose">
            <slot />
          </div>
        </UCard>
        <nav aria-label="Legal documents" class="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <NuxtLink
            v-for="doc in LEGAL_DOCUMENTS"
            :key="doc.id"
            :to="doc.to"
            :aria-current="doc.id === current ? 'page' : undefined"
            :class="doc.id === current ? 'font-semibold text-highlighted' : 'text-muted hover:text-default hover:underline'"
          >
            {{ doc.label }}
          </NuxtLink>
        </nav>
      </article>
    </div>
  </section>
</template>

<style scoped>
.legal-prose {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  font-size: var(--text-sm);
  line-height: 1.65;
  color: var(--ui-text-muted);
}
.legal-prose :deep(section) {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  scroll-margin-top: 6rem;
}
.legal-prose :deep(h2) {
  font-family: var(--font-display);
  font-size: var(--text-lg);
  line-height: 1.4;
  font-weight: 600;
  color: var(--ui-text-highlighted);
}
.legal-prose :deep(h3) {
  margin-top: 0.25rem;
  font-weight: 600;
  color: var(--ui-text-highlighted);
}
.legal-prose :deep(ul) {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding-left: 1.25rem;
  list-style: disc;
}
.legal-prose :deep(strong) {
  font-weight: 600;
  color: var(--ui-text-highlighted);
}
.legal-prose :deep(p a),
.legal-prose :deep(li a),
.legal-prose :deep(dd a) {
  color: var(--ui-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
  overflow-wrap: anywhere;
}
</style>
