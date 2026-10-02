<script setup lang="ts">
import { formatCalendarDateLabel } from '~/utils/dates'

const props = withDefaults(defineProps<{
  loading?: boolean
  dateKey: string
  today: string
  minDate?: string
  weekStartsOn?: 0 | 1
}>(), {
  loading: false,
  minDate: undefined,
  weekStartsOn: 1
})

const emit = defineEmits<{
  add: []
  manage: []
  previous: []
  next: []
  goToDay: [dateKey: string]
}>()

const label = computed(() => {
  if (props.dateKey === props.today) return 'Today'
  return formatCalendarDateLabel(props.dateKey, { month: 'short', currentDateKey: props.today })
})
const previousDisabled = computed(() => Boolean(props.minDate && props.dateKey <= props.minDate))
const nextDisabled = computed(() => props.dateKey >= props.today)
</script>

<template>
  <header
    class="mobile-root-tab-header mobile-root-tab-header--edge relative z-20 bg-[var(--mobile-ledger-header)] text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]"
  >
    <div class="mobile-root-tab-header-inner -mx-1 flex items-center gap-2 px-[var(--mobile-page-x)]">
      <template v-if="props.loading">
        <USkeleton class="h-5 flex-1 rounded" />
        <USkeleton class="size-[38px] rounded-full" />
        <USkeleton class="size-[38px] rounded-full" />
      </template>
      <template v-else>
        <div class="flex min-w-0 flex-1 items-center gap-0.5">
          <UButton
            class="mobile-icon-button mobile-icon-button--compact mobile-icon-button--header directional-chevron-button mobile-date-chevron-button mobile-period-chevron-button shrink-0"
            color="neutral"
            variant="ghost"
            size="xs"
            square
            icon="i-lucide-chevron-left"
            :disabled="previousDisabled"
            aria-label="Previous day"
            @click="emit('previous')"
          />
          <DatePopoverPicker
            model-value=""
            fit-content
            popover-align="center"
            show-today-shortcut
            :calendar-initial-date="props.dateKey"
            :min="props.minDate"
            :max="props.today"
            :today-date="props.today"
            :week-starts-on="props.weekStartsOn"
            trigger-class="min-w-0 shrink"
            :aria-label="`Choose habit date, currently ${label}`"
            @update:model-value="emit('goToDay', $event)"
          >
            <template #trigger="{ open }">
              <button
                type="button"
                class="flex min-w-0 items-center justify-center gap-0.5 rounded-full px-0.5 text-[color:var(--mobile-ledger-header-text)] outline-none transition-colors active:text-[color:var(--mobile-ledger-header-muted)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                :aria-label="`Choose habit date, currently ${label}`"
                :aria-expanded="open"
                aria-haspopup="dialog"
              >
                <span class="mobile-header-title block min-w-0 truncate text-center font-display text-xl font-black tracking-tight">{{ label }}</span>
                <UIcon name="i-lucide-chevrons-up-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-header-muted)]" aria-hidden="true" />
              </button>
            </template>
          </DatePopoverPicker>
          <UButton
            class="mobile-icon-button mobile-icon-button--compact mobile-icon-button--header directional-chevron-button mobile-date-chevron-button mobile-period-chevron-button shrink-0"
            color="neutral"
            variant="ghost"
            size="xs"
            square
            icon="i-lucide-chevron-right"
            :disabled="nextDisabled"
            aria-label="Next day"
            @click="emit('next')"
          />
        </div>
        <UButton
          class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
          color="neutral"
          variant="soft"
          size="sm"
          square
          icon="i-lucide-list"
          aria-label="Manage habits"
          @click="emit('manage')"
        />
        <UButton
          class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
          color="neutral"
          variant="soft"
          size="sm"
          square
          icon="i-lucide-plus"
          aria-label="Add habit"
          @click="emit('add')"
        />
      </template>
    </div>
  </header>
</template>
