<script setup lang="ts">
type StatusItem = {
  value: string
  label: string
}

const props = defineProps<{
  groups: StatusItem[]
  options: StatusItem[]
}>()

const group = defineModel<string>('group', { required: true })
const value = defineModel<string>('value', { required: true })
const haptics = useNativeHaptics()

const selectGroup = (nextGroup: string | number) => {
  group.value = String(nextGroup)
  void haptics.selection()
}

const selectValue = (item: StatusItem) => {
  value.value = item.value
  void haptics.selection()
}
</script>

<template>
  <div>
    <MobileSegmentedControl
      :model-value="group"
      :items="props.groups"
      aria-label="Daily status category"
      kind="tabs"
      block
      @update:model-value="selectGroup"
    />
    <div class="mobile-status-options" role="radiogroup" :aria-label="`${group} value`">
      <button
        v-for="item in props.options"
        :key="item.value"
        type="button"
        class="mobile-status-option"
        role="radio"
        :data-selected="value === item.value"
        :aria-checked="value === item.value"
        @click="selectValue(item)"
      >
        {{ item.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.mobile-status-options {
  display: flex;
  gap: 7px;
  padding-top: 10px;
  flex-wrap: wrap;
  overflow-x: auto;
  scrollbar-width: none;
}

.mobile-status-options::-webkit-scrollbar {
  display: none;
}

.mobile-status-option {
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  padding: 0 13px;
  border: 1.5px solid var(--mobile-ledger-border);
  border-radius: 9px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--mobile-ledger-muted);
}

.mobile-status-option[data-selected="true"] {
  border-color: color-mix(in srgb, var(--ui-primary) 46%, transparent);
  background: color-mix(in srgb, var(--ui-primary) 12%, var(--mobile-ledger-card));
  color: var(--ui-primary);
}
</style>
