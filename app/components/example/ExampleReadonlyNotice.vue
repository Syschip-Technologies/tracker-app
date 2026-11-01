<!--
  Invariants:
  Web read-only notice above a view-only surface: an example preview, or (T0051) an entry kept read-only after the
  free trial. Left context (icon, title, message); right action column with the same divider and buttons as the
  example guide. Text and icon default to the example wording; `icon: null` drops the icon (the trial-ended notice).
-->
<script setup lang="ts">
const props = defineProps<{
  title?: string;
  message?: string;
  icon?: string | null;
  actionLabel?: string;
  dismissible?: boolean;
  dismissLabel?: string;
}>();

const emit = defineEmits<{
  action: [];
  dismiss: [];
}>();
</script>

<template>
  <aside
    class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-stretch border-y border-default/70 bg-[color:var(--example-helper-bg)]"
    role="note"
  >
    <div class="flex min-w-0 items-center gap-2.5 px-4 py-2.5 sm:px-5">
      <span v-if="props.icon !== null" class="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <UIcon :name="props.icon ?? 'i-lucide-eye'" class="size-4" />
      </span>
      <div class="min-w-0">
        <p class="text-xs font-semibold text-default">{{ props.title ?? 'This is an example' }}</p>
        <p class="text-xs leading-5 text-muted">{{ props.message ?? 'View only — changes aren’t saved.' }}</p>
      </div>
    </div>

    <div
      v-if="props.actionLabel || props.dismissible"
      class="relative flex flex-col items-stretch justify-center gap-[0.5625rem] px-[0.5625rem] py-3"
    >
      <span aria-hidden="true" class="pointer-events-none absolute left-0 top-1/2 h-3/4 -translate-y-1/2 border-l border-default/70" />
      <AppButton
        v-if="props.actionLabel"
        size="xs"
        class="min-h-8 w-full justify-center whitespace-nowrap px-1.5 text-center text-xs leading-tight"
        @click="emit('action')"
      >
        <span>{{ props.actionLabel }}</span>
      </AppButton>
      <AppButton
        v-if="props.dismissible"
        tone="example"
        size="xs"
        class="min-h-8 w-full justify-center whitespace-nowrap px-1.5 text-center text-xs leading-tight"
        :aria-label="props.dismissLabel ?? 'Hide example'"
        @click="emit('dismiss')"
      >
        Hide
      </AppButton>
    </div>
  </aside>
</template>
