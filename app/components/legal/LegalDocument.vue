<script setup lang="ts">
// A public legal document in the site's language: two-tone title, effective date, an "On this page" list
// (sticky beside the text on wide screens, collapsible above it when narrow) and readable long-form type.
defineProps<{
  title: string
  accent: string
  effective: string
  sections: readonly { id: string, title: string }[]
}>()
</script>

<template>
  <article class="legal">
    <header class="legal-head tone-a">
      <div class="wrap">
        <p class="chapter legal-chapter"><span>Legal</span>Effective {{ effective }}</p>
        <h1 class="title title-left">{{ title }} <span class="accent">{{ accent }}</span></h1>
        <div class="lede lede-left legal-lede">
          <slot name="lede" />
        </div>
      </div>
    </header>

    <div class="legal-main tone-b">
      <div class="wrap legal-grid">
        <nav class="legal-toc" aria-label="On this page">
          <p class="toc-label">On this page</p>
          <ol>
            <li v-for="section in sections" :key="section.id">
              <a :href="`#${section.id}`">{{ section.title }}</a>
            </li>
          </ol>
        </nav>

        <details class="legal-toc-compact">
          <summary>On this page</summary>
          <ol>
            <li v-for="section in sections" :key="section.id">
              <a :href="`#${section.id}`">{{ section.title }}</a>
            </li>
          </ol>
        </details>

        <div class="legal-body">
          <slot />
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
/* Invariants: text stays at a reading measure (about 68 characters); section anchors are the documents'
   public contract (store listings and the app link to them), so ids never change once published. */
.legal-head {
  padding: clamp(132px, 16vw, 176px) var(--lp-gutter) clamp(48px, 6vw, 72px);
}

.legal-chapter {
  justify-content: flex-start;
}

.legal-lede {
  max-width: 62ch;
}

.legal-main {
  padding: clamp(48px, 6vw, 80px) var(--lp-gutter) clamp(96px, 12vw, 140px);
}

.legal-grid {
  display: grid;
  grid-template-columns: 220px minmax(0, 68ch);
  gap: clamp(48px, 7vw, 96px);
}

.legal-toc {
  position: sticky;
  top: 104px;
  align-self: start;
  max-height: calc(100vh - 128px);
  overflow-y: auto;
}

.toc-label,
.legal-toc-compact summary {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.legal-toc ol,
.legal-toc-compact ol {
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}

.legal-toc li + li {
  margin-top: 8px;
}

.legal-toc a,
.legal-toc-compact a {
  color: var(--lp-t2);
  font-size: 14px;
  line-height: 1.4;
  transition: color 0.2s;
}

.legal-toc a:hover,
.legal-toc-compact a:hover {
  color: var(--lp-t1);
}

.legal-toc-compact {
  display: none;
}

/* Long-form type for the slotted document text. */
.legal-body {
  color: var(--lp-t2);
  font-size: 17px;
  line-height: 1.7;
}

.legal-body :deep(p + p),
.legal-body :deep(p + ul),
.legal-body :deep(ul + p) {
  margin-top: 14px;
}

.legal-body :deep(ul) {
  display: grid;
  gap: 10px;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}

.legal-body :deep(li) {
  position: relative;
  padding-left: 20px;
}

.legal-body :deep(li)::before {
  content: '';
  position: absolute;
  top: 0.72em;
  left: 2px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--lp-accent-text);
}

.legal-body :deep(strong),
.legal-body :deep(h3) {
  color: var(--lp-t1);
  font-weight: 600;
}

.legal-body :deep(h3) {
  margin: 28px 0 8px;
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 500;
}

.legal-body :deep(a) {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--lp-accent-text) 40%, transparent);
  text-underline-offset: 3px;
}

.legal-body :deep(.legal-fine) {
  color: var(--lp-t3);
  font-size: 14px;
}

@media (max-width: 900px) {
  .legal-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 32px;
  }

  .legal-toc {
    display: none;
  }

  .legal-toc-compact {
    display: block;
    padding: 16px 0;
    border-top: 1px solid var(--lp-line);
    border-bottom: 1px solid var(--lp-line);
  }

  .legal-toc-compact summary {
    cursor: pointer;
  }

  .legal-toc-compact li + li {
    margin-top: 10px;
  }
}
</style>
