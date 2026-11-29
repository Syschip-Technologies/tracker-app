<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import type { ContentPage } from '~~/lib/marketing/types'

// Invariants: the one place All My Days speaks on a page about other apps (owner, 2026-11-29): labelled as ours,
// visually apart from the comparison, and its trial link counted as the 'panel' placement.
defineProps<{ page: ContentPage }>()
const { signupLink } = usePublicFunnel()
</script>

<template>
  <aside v-if="page.panel" class="panel" :aria-labelledby="`${page.id}-panel`">
    <p class="panel-label">From All My Days</p>
    <h2 :id="`${page.id}-panel`" class="panel-title">{{ page.panel.title }}</h2>
    <p class="panel-text"><MarketingRich :text="page.panel.text" /></p>
    <div class="panel-actions">
      <NuxtLink :to="signupLink(page.id, 'panel')" class="btn-solid btn-small">Try it free for {{ TRIAL_DURATION_DAYS }} days</NuxtLink>
      <NuxtLink v-for="link in page.panel.links ?? []" :key="link.to" :to="link.to" class="btn-quiet btn-small">{{ link.label }}</NuxtLink>
    </div>
  </aside>
</template>

<style scoped>
.panel {
  max-width: 760px;
  margin-top: clamp(48px, 6vw, 72px);
  padding: clamp(24px, 4vw, 36px);
  border: 1px solid var(--lp-line-2);
  border-radius: 28px;
  background:
    radial-gradient(100% 60% at 0% 0%, rgba(59, 130, 246, 0.1), transparent 65%),
    var(--lp-surface);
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
  max-width: 64ch;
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
</style>
