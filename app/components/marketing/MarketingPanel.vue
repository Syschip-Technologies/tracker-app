<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { STORY_SCREENSHOT } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'

// Invariants: the one place All My Days speaks on a page about other apps (owner, 2026-11-29): labelled as ours,
// visually apart from the comparison, with the product beside the invitation, and its trial link counted as the
// 'panel' placement. The trade-offs that page weighs (`caveat`) sit beside the trial, at the point of decision. On guides it is the offer at the point where the reader would otherwise start by hand.
const props = defineProps<{ page: ContentPage }>()
const { signupLink } = usePublicFunnel()
const fine = [`${TRIAL_DURATION_DAYS}-day free trial on the web. No card needed.`, props.page.panel?.caveat].filter(Boolean).join(' ')
</script>

<template>
  <aside v-if="page.panel" class="panel" :aria-labelledby="`${page.id}-panel`">
    <div class="panel-inner">
      <div class="panel-body">
        <p class="panel-label">From All My Days</p>
        <h2 :id="`${page.id}-panel`" class="panel-title">{{ page.panel.title }}</h2>
        <p class="panel-text"><MarketingRich :text="page.panel.text" /></p>
        <div class="panel-actions">
          <NuxtLink :to="signupLink(page.id, 'panel')" class="btn-solid btn-small">Try All My Days free</NuxtLink>
        </div>
        <p class="fine panel-fine">{{ fine }}</p>
        <p v-if="page.panel.links?.length" class="panel-links">
          <NuxtLink v-for="link in page.panel.links" :key="link.to" :to="link.to">{{ link.label }}</NuxtLink>
        </p>
      </div>
      <img
        class="panel-shot"
        :src="STORY_SCREENSHOT.src"
        :alt="STORY_SCREENSHOT.alt"
        :width="STORY_SCREENSHOT.width"
        :height="STORY_SCREENSHOT.height"
        loading="lazy"
        decoding="async"
      >
    </div>
  </aside>
</template>

<style scoped>
/* Text and product side by side when the panel has room (a container query: the panel sits in article columns of
   different widths); the capture drops below the text when narrow. */
.panel {
  container-type: inline-size;
  max-width: 920px;
  margin-top: clamp(48px, 6vw, 72px);
  padding: clamp(24px, 4vw, 36px);
  border: 1px solid var(--lp-line-2);
  border-radius: 28px;
  background:
    radial-gradient(100% 60% at 0% 0%, rgba(59, 130, 246, 0.12), transparent 65%),
    var(--lp-surface);
}

.panel-inner {
  display: grid;
  gap: 24px;
}

@container (min-width: 680px) {
  .panel-inner {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    align-items: center;
  }
}

.panel-label {
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 12px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.panel-title {
  margin-top: 10px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(22px, 2.4vw, 26px);
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.25;
  text-wrap: balance;
}

.panel-text {
  max-width: 60ch;
  margin-top: 12px;
  color: var(--lp-t2);
  font-size: 16px;
  line-height: 1.65;
}

.panel-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 22px;
}

.panel-fine {
  margin-top: 10px;
}

.panel-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-top: 14px;
  font-size: 15px;
}

.panel-links a {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--lp-accent-text) 40%, transparent);
  text-underline-offset: 3px;
}

.panel-shot {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 4 / 3;
  border: 1px solid var(--lp-line-2);
  border-radius: 16px;
  object-fit: cover;
  object-position: 40% 60%;
}
</style>
