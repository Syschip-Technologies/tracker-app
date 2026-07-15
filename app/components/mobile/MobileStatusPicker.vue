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
