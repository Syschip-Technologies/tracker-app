<script setup lang="ts">
import {
  STORY_EXPORT_EXCERPT_MAX_LENGTH,
  storyExportExcerpt,
  storyExportExcerptWasShortened,
  type StoryExportNoteSize
} from '~~/lib/domain/storyExport'

const props = withDefaults(defineProps<{
  source: string | null | undefined
  mobile?: boolean
}>(), {
  mobile: false
})

const enabled = defineModel<boolean>('enabled', { required: true })
const excerpt = defineModel<string>('excerpt', { required: true })
const size = defineModel<StoryExportNoteSize>('size', { required: true })
const initialExcerpt = computed(() => storyExportExcerpt(props.source, true))
const wasShortened = computed(() => storyExportExcerptWasShortened(props.source))
const changed = computed(() => excerpt.value !== initialExcerpt.value)
const sizeOptions: Array<{ label: string, value: StoryExportNoteSize }> = [
  { label: 'Small', value: 'small' },
  { label: 'Medium', value: 'medium' },
  { label: 'Large', value: 'large' }
]

function reset() {
  excerpt.value = initialExcerpt.value
}
</script>

<template>
  <section
    class="space-y-3 rounded-card px-3 py-2.5"
    :class="mobile
      ? 'bg-[color:var(--mobile-ledger-card)] text-[color:var(--mobile-ledger-text)]'
      : 'bg-elevated text-default'"
  >
    <label class="flex min-h-7 items-center justify-between gap-4 text-sm" :class="mobile ? 'font-semibold' : 'font-medium text-highlighted'">
      <span>Include notes</span>
      <USwitch v-model="enabled" color="primary" aria-label="Include notes" />
    </label>

    <div v-if="enabled" class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-semibold" :class="mobile ? 'text-[color:var(--mobile-ledger-muted)]' : 'text-muted'">
          Note size
        </span>
        <div
          class="inline-grid grid-cols-3 rounded-lg p-1"
          :class="mobile ? 'bg-[color:var(--mobile-ledger-field)]' : 'bg-default'"
          role="radiogroup"
          aria-label="Note text size"
        >
          <UButton
            v-for="option in sizeOptions"
            :key="option.value"
            color="neutral"
            :variant="size === option.value ? 'soft' : 'ghost'"
            size="xs"
            class="justify-center rounded-md px-2.5"
            role="radio"
            :aria-checked="size === option.value"
            @click="size = option.value"
          >
            {{ option.label }}
          </UButton>
        </div>
      </div>

      <p
        v-if="wasShortened"
        class="text-note leading-relaxed"
        :class="mobile ? 'text-[color:var(--mobile-ledger-muted)]' : 'text-muted'"
      >
        A short excerpt is included. Edit it for this card; your saved notes stay unchanged.
      </p>
      <UTextarea
        v-if="wasShortened"
        v-model="excerpt"
        :maxlength="STORY_EXPORT_EXCERPT_MAX_LENGTH"
        :rows="4"
        autoresize
        :maxrows="7"
        class="w-full"
        aria-label="Notes included in the share card"
      />
      <div
        v-if="wasShortened"
        class="flex min-h-7 items-center justify-between gap-3 text-xs tabular-nums"
        :class="mobile ? 'text-[color:var(--mobile-ledger-muted)]' : 'text-muted'"
      >
        <span>{{ excerpt.length }} / {{ STORY_EXPORT_EXCERPT_MAX_LENGTH }}</span>
        <UButton
          v-if="changed"
          color="neutral"
          variant="ghost"
          size="xs"
          class="rounded-full"
          @click="reset"
        >
          Reset excerpt
        </UButton>
      </div>
    </div>
  </section>
</template>
