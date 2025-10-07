<script setup lang="ts">
import { ref, computed } from 'vue';
import { todayKey } from '~/utils/dates';

const isOpen = defineModel<boolean>('open', { default: false });

const props = defineProps<{
  onOpenDay?: (dateKey: string) => void;
}>();

const currentYear = new Date().getFullYear();
const years = [currentYear - 1, currentYear, currentYear + 1].map(y => ({ label: String(y), value: y }));
const selectedYear = ref<number>(years.find(y => y.value === currentYear)?.value ?? currentYear);

const specificDay = ref<string>('');
const maxDate = todayKey();

const canOpenDay = computed(() => specificDay.value.trim().length > 0);

const handleOpenDay = () => {
  if (canOpenDay.value && props.onOpenDay) {
    props.onOpenDay(specificDay.value);
    specificDay.value = '';
  }
};
</script>

<template>
  <!-- Left slideover, full height, UI-only -->
  <USlideover
    v-model:open="isOpen"
    side="left"
    :ui="{
      header: 'px-4 py-3 border-b border-default/60',
      body: 'px-4 py-4'
    }"
  >
    <!-- Custom header to show title and right-aligned collapse arrow -->
    <template #header>
      <div class="flex items-center gap-3 w-full">
        <h3 class="text-base font-semibold flex-1">View Options</h3>
        <UButton
          icon="i-lucide-chevron-left"
          variant="ghost"
          color="neutral"
          aria-label="Collapse"
          class="ml-auto"
          @click="isOpen = false"
        />
      </div>
    </template>

    <template #body>
      <!-- Year selector (UI only) -->
      <section class="space-y-2">
        <h4 class="text-sm font-medium text-muted-foreground">Year</h4>
        <USelect
          v-model="selectedYear"
          :items="years"
          option-attribute="label"
          value-attribute="value"
          class="w-full"
        />
      </section>

      <div class="my-4 border-t border-default/60" />

      <!-- Edit specific day (UI only) -->
      <section class="space-y-2">
        <h4 class="text-sm font-medium text-muted-foreground">Edit Specific Day</h4>
        <div class="flex items-center gap-2">
          <UInput
            v-model="specificDay"
            type="date"
            class="w-full"
            :max="maxDate"
          />
          <UButton
            color="primary"
            variant="soft"
            icon="i-lucide-corner-down-right"
            :disabled="!canOpenDay"
            aria-label="Open day editor"
            @click="handleOpenDay"
          />
        </div>
      </section>
    </template>
  </USlideover>
</template>
