<template>
  <main class="space-y-10 px-6 py-10">
    <UCard class="max-w-3xl mx-auto">
      <template #header>
        <h1 class="font-display text-3xl font-semibold text-highlighted">
          Lumidia Tracker
        </h1>
      </template>
      <p class="text-muted">
        A focused workspace for capturing moods, habits, and notes in seconds. The new
        typography pairs Outfit for headings with IBM Plex Sans for body copy to match the
        dense-soft feel from the design brief.
      </p>
    </UCard>
    <ImageGallery />
    <RedirectsPanel />
    <MessagesPanel />
  </main>
</template>
