<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true })

const heroDescription = 'Memories, photos, journal and habits, together and private, on one beautiful timeline of your life.'
useHead({
  title: 'All My Days — Your private life archive',
  meta: [
    { name: 'description', content: heroDescription },
    { property: 'og:description', content: heroDescription }
  ]
})

const features = [
  { title: 'Journal', body: 'Write a line or a page each day, with your mood and photos.', icon: 'i-lucide-notebook-pen' },
  { title: 'Habits', body: 'Track habits and streaks, and see your progress across weeks and months.', icon: 'i-lucide-flame' },
  { title: 'My Story', body: 'Keep memories and life phases together on one timeline.', icon: 'i-lucide-milestone' },
  { title: 'Photos and videos', body: 'Keep the media that matters next to the moments it belongs to.', icon: 'i-lucide-images' },
  { title: 'Yours to export', body: 'Export or delete your content at any time.', icon: 'i-lucide-archive' },
  { title: 'Private by design', body: 'No ads, no selling your data, and your content is never used to train AI models.', icon: 'i-lucide-shield-check' }
]
</script>

<template>
  <!-- Hero -->
  <section class="py-8 lg:py-12">
    <UContainer class="grid gap-10 lg:grid-cols-2 items-center">
      <div>
        <h1 class="font-display text-4xl sm:text-5xl font-semibold tracking-tight">
          4,000 weeks in a life.
          <span class="text-primary">Keep your best moments.</span>
        </h1>
        <p class="text-muted mt-4 max-w-prose">{{ heroDescription }}</p>
        <div class="mt-6 flex gap-3">
          <UButton color="primary" size="md" to="/login?tab=signup">Start free</UButton>
          <UButton color="neutral" variant="ghost" size="md" to="/pricing">See pricing</UButton>
        </div>
        <p class="text-sm text-muted mt-4">On the web, iPhone and Android.</p>
      </div>
      <div class="overflow-hidden rounded-xl border border-default/60 shadow-lg">
        <img
          src="/landing/hero-story.webp"
          alt="All My Days: My Story timeline with memories, life phases and a year overview"
          width="2080"
          height="1170"
          class="block w-full h-auto"
          fetchpriority="high"
        >
      </div>
    </UContainer>
  </section>

  <!-- Features -->
  <section class="py-8 lg:py-12">
    <UContainer>
      <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <UCard v-for="f in features" :key="f.title">
          <template #header>
            <div class="flex items-center gap-2">
              <UIcon :name="f.icon" class="h-5 w-5" />
              <h3 class="font-semibold">{{ f.title }}</h3>
            </div>
          </template>
          <p class="text-sm text-muted">{{ f.body }}</p>
        </UCard>
      </div>
    </UContainer>
  </section>
</template>
