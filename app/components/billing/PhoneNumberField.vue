<script setup lang="ts">
/** Invariants: the country picker (flag and dialling code) and the number are one field group; the
 * number is typed without its code. On leaving the field a valid number is shown back in its
 * spaced form, and a number typed or pasted with its own +code moves the picker to that country
 * (unless the country is locked, e.g. India for rupee plans). Validity is the caller's. */
import type { PhoneTools } from '~/utils/phoneInput';

const props = defineProps<{ tools: PhoneTools | null; countryLocked?: boolean; disabled?: boolean; placeholder?: string; inputUi?: Record<string, string> }>();
const number = defineModel<string>({ required: true });
const country = defineModel<string>('country', { required: true });

const flag = (code: string) => `i-circle-flags-${code.toLowerCase()}`;
const dialCode = computed(() => props.tools?.callingCode(country.value) ?? '');
const countryName = computed(() => props.tools?.countries.find(item => item.code === country.value)?.name ?? country.value);

function settle() {
  const parsed = props.tools?.parse(number.value, country.value);
  if (!parsed) return;
  if (parsed.country && parsed.country !== country.value) {
    if (props.countryLocked) return;
    country.value = parsed.country;
  }
  number.value = parsed.national;
}
defineExpose({ settle });
</script>

<template>
  <UFieldGroup class="w-full">
    <USelectMenu
      v-model="country"
      :items="tools?.countries ?? []"
      value-key="code"
      label-key="name"
      :filter-fields="['name', 'code', 'dialCode']"
      :search-input="{ placeholder: 'Search country', icon: 'i-lucide-search' }"
      :content="{ align: 'start' }"
      :disabled="disabled || countryLocked || !tools"
      :aria-label="`Country code: ${countryName} ${dialCode}`"
      trailing-icon="i-lucide-chevrons-up-down"
      :ui="{ base: 'pe-8', content: 'w-64', trailingIcon: 'size-4', ...inputUi }"
    >
      <span class="flex items-center gap-1.5">
        <UIcon :name="flag(country)" class="size-5 shrink-0" aria-hidden="true" />
        <span class="tabular-nums">{{ dialCode }}</span>
      </span>
      <template #item-leading="{ item }">
        <UIcon :name="flag(item.code)" class="size-5 shrink-0" aria-hidden="true" />
      </template>
      <template #item-label="{ item }">
        {{ item.name }} <span class="text-muted tabular-nums">{{ item.dialCode }}</span>
      </template>
    </USelectMenu>
    <UInput
      v-model="number"
      type="tel"
      autocomplete="tel-national"
      inputmode="tel"
      aria-label="Mobile number"
      :placeholder="placeholder"
      class="min-w-0 flex-1"
      :ui="inputUi"
      :disabled="disabled"
      @blur="settle"
    />
  </UFieldGroup>
</template>
