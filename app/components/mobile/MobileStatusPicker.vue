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

const selectGroup = (item: StatusItem) => {
  group.value = item.value
  void haptics.selection()
}

const selectValue = (item: StatusItem) => {
  value.value = item.value
  void haptics.selection()
}
</script>

<template>
  <div>
    <div class="mobile-status-tabs" role="tablist" aria-label="Daily status category">
      <button
        v-for="item in props.groups"
        :key="item.value"
        type="button"
        class="mobile-status-tab"
        role="tab"
        :data-active="group === item.value"
        :aria-selected="group === item.value"
        @click="selectGroup(item)"
      >
        {{ item.label }}
      </button>
    </div>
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
.mobile-status-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-bottom: 1px solid var(--mobile-ledger-divider);
}

.mobile-status-tab {
  position: relative;
  min-height: 40px;
  padding: 0 3px 6px;
  border-bottom: 2px solid transparent;
  font-size: 12px;
  font-weight: 600;
  color: var(--mobile-ledger-muted);
}

.mobile-status-tab[data-active="true"] {
  border-bottom-color: var(--ui-primary);
  color: var(--ui-primary);
}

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
