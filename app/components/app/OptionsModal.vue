<script setup lang="ts">
import { ref, computed } from 'vue';
import { useViewPreference } from '~/composables/useViewPreference';

const props = defineProps<{
  isOpen: boolean;
}>();

const emit = defineEmits<{
  'update:isOpen': [value: boolean];
  close: [];
}>();

const open = computed({
  get: () => props.isOpen,
  set: (value) => {
    emit('update:isOpen', value);
  }
});

type SettingsCategory = 'general' | 'appearance' | 'views' | 'account';

const activeCategory = ref<SettingsCategory>('general');

const categories = [
  { value: 'general', label: 'General' },
  { value: 'appearance', label: 'Appearance' },
  { value: 'views', label: 'Views' },
  { value: 'account', label: 'Account' }
] as const;

const { mode, setMode } = useViewPreference();

const handleClose = () => {
  emit('update:isOpen', false);
  emit('close');
};
</script>

<template>
  <UModal v-model:open="open" class="max-w-2xl">
    <template #content>
      <UCard>
        <div class="flex gap-6 min-h-[400px]">
          <!-- Left Sidebar Navigation -->
          <div class="w-32 flex-shrink-0 space-y-1">
            <UButton
              v-for="cat in categories"
              :key="cat.value"
              :variant="activeCategory === cat.value ? 'soft' : 'ghost'"
              :color="activeCategory === cat.value ? 'primary' : 'neutral'"
              class="w-full justify-start"
              @click="activeCategory = cat.value"
            >
              {{ cat.label }}
            </UButton>
          </div>

          <!-- Vertical Divider -->
          <div class="border-r border-default flex-shrink-0"></div>

          <!-- Right Content Area -->
          <div class="flex-1 space-y-6">
            <!-- General Settings -->
            <div v-if="activeCategory === 'general'" class="space-y-4">
              <div>
                <h3 class="text-base font-medium text-default mb-3">General</h3>
                <div class="border-b border-default"></div>
              </div>
              <p class="text-sm text-muted">No options available yet.</p>
            </div>

            <!-- Appearance Settings -->
            <div v-else-if="activeCategory === 'appearance'" class="space-y-4">
              <div>
                <h3 class="text-base font-medium text-default mb-3">Appearance</h3>
                <div class="border-b border-default"></div>
              </div>
              <p class="text-sm text-muted">No options available yet.</p>
            </div>

            <!-- Views Settings -->
            <div v-else-if="activeCategory === 'views'" class="space-y-4">
              <div>
                <h3 class="text-base font-medium text-default mb-3">Views</h3>
                <div class="border-b border-default"></div>
              </div>
              
              <div class="space-y-5">
                <!-- Diary Subsection -->
                <div class="space-y-3">
                  <h4 class="text-sm font-semibold text-default">Diary</h4>
                  
                  <div>
                    <label class="block text-sm text-muted mb-2">Default scroll</label>
                    <URadioGroup
                      :model-value="mode"
                      :items="[
                        { label: 'Current Month', value: 'current' },
                        { label: 'Full View', value: 'full' }
                      ]"
                      @update:model-value="(val) => setMode(val as 'current' | 'full')"
                    />
                  </div>
                </div>
              </div>
            </div>

            <!-- Account Settings -->
            <div v-else-if="activeCategory === 'account'" class="space-y-4">
              <div>
                <h3 class="text-base font-medium text-default mb-3">Account</h3>
                <div class="border-b border-default"></div>
              </div>
              <p class="text-sm text-muted">No options available yet.</p>
            </div>
          </div>
        </div>
      </UCard>
    </template>
  </UModal>
</template>
