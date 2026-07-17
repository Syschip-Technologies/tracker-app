<script setup lang="ts">
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home';

definePageMeta({
  ssr: false,
  validate: () => import.meta.dev
});

useHead({ title: 'Resurfacing gallery - All My Days' });

const colorMode = useColorMode();
const isDark = computed(() => colorMode.value === 'dark');

type GalleryFixture = {
  id: string;
  label: string;
  detail: string;
  card: ResurfacingCardPayload;
};

function imageMedia(
  id: string,
  url: string,
  width: number,
  height: number
): ResurfacingMedia {
  const ratio = width / height;
  return {
    mediaId: id,
    mediaKind: 'image',
    contentType: 'image/jpeg',
    originalUrl: url,
    thumbUrl: url,
    aspect: ratio < 0.88 ? 'portrait' : ratio > 1.12 ? 'landscape' : 'square',
    width,
    height,
    aspectRatio: ratio,
    durationMs: null
  };
}

function buildCard(
  id: string,
  overrides: Partial<ResurfacingCardPayload>
): ResurfacingCardPayload {
  return {
    candidateKey: `dev-${id}`,
    resurfacingKey: `dev-${id}-resurfacing`,
    sourceKind: 'journal-day',
    sourceId: `dev-source-${id}`,
    sourceDate: '2025-07-10',
    lookbackKind: 'exact-year',
    dateLabel: '10 July 2025',
    badge: '1 year ago',
    headline: 'A remembered day',
    snippet: null,
    longText: null,
    supportingText: null,
    layout: 'text-feature',
    media: [],
    storyDetails: null,
    presentationVersion: 1,
    ...overrides
  };
}

const journalOne = imageMedia('journal-one', '/examples/journal-1.jpg', 1200, 1600);
const journalTwo = imageMedia('journal-two', '/examples/journal-2.jpg', 1600, 1200);
const eventOne = imageMedia('event-one', '/examples/event-1.jpg', 1600, 1067);
const eventTwo = imageMedia('event-two', '/examples/event-2.jpg', 1067, 1600);
const phaseOne = imageMedia('phase-one', '/examples/phase-1.jpg', 1600, 1200);
const phaseTwo = imageMedia('phase-two', '/examples/phase-2.jpg', 1200, 1600);
const phaseThree = imageMedia('phase-three', '/examples/phase-3.jpg', 1600, 1200);

const fixtures: GalleryFixture[] = [
  {
    id: 'journal-text',
    label: 'Journal entry',
    detail: 'Quote ledger without media',
    card: buildCard('journal-text', {
      sourceKind: 'journal-day',
      headline: 'The quiet morning walk',
      longText: 'The quiet morning walk gave me enough space to finally see what mattered.',
      layout: 'text-feature'
    })
  },
  {
    id: 'journal-single-media',
    label: 'Journal memory',
    detail: 'Single portrait image with caption',
    card: buildCard('journal-single-media', {
      sourceKind: 'media-day',
      headline: 'Coffee and nowhere else to be',
      snippet: 'Coffee, a long conversation, and nowhere else we needed to be.',
      layout: 'photo-full-caption',
      media: [journalOne]
    })
  },
  {
    id: 'journal-multiple-media',
    label: 'Journal memory',
    detail: 'Mixed-aspect media layout',
    card: buildCard('journal-multiple-media', {
      sourceKind: 'media-day',
      headline: 'A day worth keeping',
      snippet: 'Small moments from a day that became more important with time.',
      layout: 'photo-duo',
      media: [journalTwo, journalOne]
    })
  },
  {
    id: 'story-event-text',
    label: 'Story event',
    detail: 'Timeline event without media',
    card: buildCard('story-event-text', {
      sourceKind: 'story-event',
      headline: 'The first prototype went live',
      supportingText: 'Shared it with three close friends. Their reactions made the months ahead feel possible.',
      layout: 'story-feature',
      storyDetails: { kind: 'event', eventDate: '2025-07-10' }
    })
  },
  {
    id: 'story-event-media',
    label: 'Story event',
    detail: 'Timeline event with two images',
    card: buildCard('story-event-media', {
      sourceKind: 'story-event',
      headline: 'The first prototype went live',
      supportingText: 'Shared it with three close friends. Their reactions made the months ahead feel possible.',
      layout: 'photo-duo',
      media: [eventOne, eventTwo],
      storyDetails: { kind: 'event', eventDate: '2025-07-10' }
    })
  },
  {
    id: 'phase-text',
    label: 'Phase began',
    detail: 'Ongoing phase without media',
    card: buildCard('phase-text', {
      sourceKind: 'phase-start',
      headline: 'Building All My Days',
      supportingText: 'Started building a daily tracker with real depth and attention to craft.',
      layout: 'story-feature',
      storyDetails: {
        kind: 'phase',
        startDate: '2025-07-10',
        endDate: null,
        boundary: 'start'
      }
    })
  },
  {
    id: 'phase-media',
    label: 'Phase began',
    detail: 'Ongoing phase with mixed media',
    card: buildCard('phase-media', {
      sourceKind: 'phase-start',
      headline: 'Building All My Days',
      supportingText: 'The day a private idea became an active project.',
      layout: 'photo-duo',
      media: [phaseOne, phaseTwo, phaseThree],
      storyDetails: {
        kind: 'phase',
        startDate: '2025-07-10',
        endDate: null,
        boundary: 'start'
      }
    })
  },
  {
    id: 'phase-ended',
    label: 'Phase ended',
    detail: 'Completed phase without media',
    card: buildCard('phase-ended', {
      sourceKind: 'phase-end',
      sourceDate: '2024-07-10',
      dateLabel: '10 July 2024',
      badge: '2 years ago',
      headline: 'Year of Health & Fitness',
      supportingText: 'Fourteen months of consistent training, better sleep, and a healthier relationship with food.',
      layout: 'story-feature',
      storyDetails: {
        kind: 'phase',
        startDate: '2023-04-12',
        endDate: '2024-07-10',
        boundary: 'end'
      }
    })
  },
  {
    id: 'habit-total',
    label: 'Habit achievement',
    detail: 'Cumulative measured total',
    card: buildCard('habit-total', {
      sourceKind: 'habit-milestone',
      sourceDate: '2026-07-10',
      dateLabel: '10 July 2026',
      badge: '5 days ago',
      headline: '2,000',
      snippet: 'minutes logged',
      longText: "You're building leverage. The numbers reflect your focus!",
      supportingText: 'Deep Work',
      layout: 'habit-metric'
    })
  },
  {
    id: 'habit-streak',
    label: 'Habit achievement',
    detail: 'Short restraint streak value',
    card: buildCard('habit-streak', {
      sourceKind: 'habit-milestone',
      sourceDate: '2026-07-10',
      dateLabel: '10 July 2026',
      badge: '5 days ago',
      headline: '20',
      snippet: 'clear days in a row',
      longText: 'Steady and within range since 20 June.',
      supportingText: 'No Junk Food',
      layout: 'habit-metric'
    })
  }
];

function toggleTheme() {
  colorMode.preference = isDark.value ? 'light' : 'dark';
}
</script>

<template>
  <main class="min-h-dvh bg-[var(--ui-bg)] text-default">
    <header class="sticky top-0 z-20 border-b border-default bg-[color:var(--ui-bg)]/95 backdrop-blur">
      <div class="mx-auto flex max-w-[96rem] items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Development gallery</p>
          <h1 class="font-display text-xl font-semibold text-highlighted sm:text-2xl">Web resurfacing variants</h1>
        </div>
        <UButton
          :icon="isDark ? 'i-lucide-sun' : 'i-lucide-moon'"
          color="neutral"
          variant="outline"
          :label="isDark ? 'Light theme' : 'Dark theme'"
          @click="toggleTheme"
        />
      </div>
    </header>

    <div class="mx-auto grid max-w-[96rem] grid-cols-1 gap-x-8 gap-y-12 px-5 py-8 sm:px-8 xl:grid-cols-2">
      <section
        v-for="fixture in fixtures"
        :key="fixture.id"
        class="min-w-0"
      >
        <div class="mb-3 flex items-baseline justify-between gap-4 border-b border-default pb-2">
          <h2 class="text-sm font-semibold text-highlighted">{{ fixture.label }}</h2>
          <p class="text-right text-xs text-muted">{{ fixture.detail }}</p>
        </div>
        <HomeResurfacingCard :card="fixture.card" />
      </section>
    </div>
  </main>
</template>
