<script setup lang="ts">
import type { HomePayload } from '~~/lib/domain/home';

definePageMeta({
  ssr: false,
  validate: () => import.meta.dev
});

useHead({ title: '31 July resurfacing card - All My Days' });

const targetDate = '2026-07-31';
const targetDateLabel = '31 July 2026';

const {
  data: homePayload,
  error,
  status,
  refresh
} = await useFetch<HomePayload>('/api/home', {
  query: { forDate: targetDate }
});

const resurfacingCard = computed(() => homePayload.value?.resurfacing ?? null);
</script>

<template>
  <main class="min-h-dvh bg-[var(--ui-bg)] text-default">
    <header class="border-b border-default bg-[color:var(--ui-bg)]">
      <div class="mx-auto flex max-w-[72rem] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Development preview</p>
          <h1 class="font-display text-xl font-semibold text-highlighted sm:text-2xl">
            Resurfacing card for {{ targetDateLabel }}
          </h1>
        </div>

        <div class="flex items-center gap-2">
          <UButton
            to="/dev/resurfacing"
            icon="i-lucide-layout-grid"
            label="Variant gallery"
            color="neutral"
            variant="outline"
          />
          <UButton
            icon="i-lucide-refresh-cw"
            label="Refresh"
            color="neutral"
            variant="outline"
            :loading="status === 'pending'"
            @click="() => refresh()"
          />
        </div>
      </div>
    </header>

    <section class="mx-auto w-full max-w-[42rem] px-5 py-8 sm:px-8">
      <div
        v-if="status === 'pending' && !homePayload"
        class="flex min-h-48 items-center justify-center gap-3 text-sm text-muted"
      >
        <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin" />
        Loading resurfacing card
      </div>

      <UAlert
        v-else-if="error"
        icon="i-lucide-circle-alert"
        color="error"
        variant="subtle"
        title="Could not load the resurfacing card"
        :description="error.message"
      />

      <HomeResurfacingCard
        v-else-if="resurfacingCard"
        :card="resurfacingCard"
      />

      <div
        v-else
        class="flex min-h-48 flex-col items-center justify-center gap-2 border-y border-default py-10 text-center"
      >
        <UIcon name="i-ion-footsteps" class="size-6 text-muted" />
        <p class="font-medium text-highlighted">No resurfacing card was selected</p>
        <p class="text-sm text-muted">There is no card for {{ targetDateLabel }} in this account.</p>
      </div>
    </section>
  </main>
</template>
