<script setup lang="ts">
import type { ContentExample } from '~~/lib/marketing/types'

// Invariants: a worked example in a few steps (what someone says and what they get, or a filled-in timeline),
// read left to right on wide screens and top to bottom on narrow ones. Each step takes the next story tone, so the
// sequence reads as one example rather than a list of features.
defineProps<{ example: ContentExample, id: string }>()
const TONES = ['tone-blue', 'tone-teal', 'tone-amber', 'tone-rose']
</script>

<template>
  <section :id="id" class="example" :aria-labelledby="`${id}-title`">
    <h2 :id="`${id}-title`" class="example-title">{{ example.title }}</h2>
    <p v-if="example.intro" class="example-intro"><MarketingRich :text="example.intro" /></p>
    <ol class="example-steps">
      <li v-for="(step, index) in example.steps" :key="step.title" class="example-step" :class="TONES[index % TONES.length]">
        <p class="step-kicker">{{ step.kicker }}</p>
        <p class="step-heading">{{ step.title }}</p>
        <p class="step-text"><MarketingRich :text="step.text" /></p>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.example {
  margin-top: clamp(56px, 7vw, 88px);
  /* "See an example" lands on the heading, clear of the fixed header. */
  scroll-margin-top: 96px;
}

.example-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(22px, 2.4vw, 26px);
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.25;
}

.example-intro {
  max-width: 64ch;
  margin-top: 12px;
  color: var(--lp-t2);
}

.example-steps {
  display: grid;
  /* Two by two in the reading column (four chapters never leave one alone on a row), one column on phones. */
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 16px;
  margin: 24px 0 0;
  padding: 0;
  list-style: none;
}

.example-step {
  position: relative;
  padding: 20px 22px 22px;
  border: 1px solid var(--lp-line-2);
  border-top: 3px solid var(--tone);
  border-radius: 18px;
  background: var(--lp-surface);
}

.step-kicker {
  color: var(--tone);
  font-family: var(--lp-display);
  font-size: 12px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.step-heading {
  margin-top: 8px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 500;
  line-height: 1.35;
  text-wrap: balance;
}

.step-text {
  margin-top: 8px;
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.55;
}

.step-text :deep(strong) {
  color: var(--lp-t1);
  font-weight: 600;
}
</style>
