<script setup lang="ts">
import { ref, computed } from 'vue';
import { useTextWidth } from '~/composables/useTextWidth';

// Dev-only: ensure first paint is on client so cards size correctly without SSR flash
definePageMeta({ ssr: false });

// Sample data for testing
const cards = ref([
  { id: 1, text: '' },
  { id: 2, text: 'Short' },
  { id: 3, text: 'This is a medium length text' },
  { id: 4, text: 'This is a much longer text that should expand the card significantly to show the dynamic width behavior' },
  { id: 5, text: '' },
  { id: 6, text: 'Another card sdf' },
  { id: 7, text: '' },
  { id: 8, text: 'Test card with some content to see wrapping' },
]);

const addCard = () => {
  cards.value.push({
    id: cards.value.length + 1,
    text: ''
  });
};
</script>

<template>
  <div class="min-h-screen bg-default text-default p-8">
    <div class="max-w-7xl mx-auto">
      <div class="mb-8">
        <h1 class="font-display text-2xl font-semibold mb-2">Expanding Card Test</h1>
        <p class="text-sm text-muted mb-4">
          Type in the cards below to see them expand horizontally. Cards wrap to the next row when they reach the container edge.
        </p>
        <UButton @click="addCard" size="sm" color="primary" variant="soft">
          Add Card
        </UButton>
      </div>

      <!-- Flexbox container with wrapping -->
      <ClientOnly>
        <div class="flex flex-wrap gap-2 border-2 border-dashed p-4" style="border-color: rgb(var(--ui-border) / 0.3); border-radius: var(--ui-radius);">
          <ExpandableCard
            v-for="card in cards"
            :key="card.id"
            v-model="card.text"
            :card-id="card.id"
          />
        </div>
        <template #fallback>
          <div class="flex flex-wrap gap-2 border-2 border-dashed p-4" style="border-color: rgb(var(--ui-border) / 0.15); border-radius: var(--ui-radius);">
            <div v-for="n in 4" :key="n" class="h-[100px] bg-[rgb(var(--ui-bg)/0.3)] border-2" style="border-color: rgb(var(--ui-border) / 0.2); border-radius: var(--ui-radius); width: 160px;"></div>
          </div>
        </template>
      </ClientOnly>

      <!-- Debug info -->
      <div class="mt-8 p-4" style="background-color: rgb(var(--ui-bg-muted) / 0.3); border-radius: var(--ui-radius);">
        <h3 class="font-semibold mb-2 text-sm">Debug Info:</h3>
        <div class="text-xs font-mono space-y-1">
          <div v-for="card in cards" :key="card.id" class="text-muted">
            Card {{ card.id }}: "{{ card.text }}" ({{ card.text.length }} chars)
          </div>
        </div>
      </div>
    </div>
  </div>
</template>