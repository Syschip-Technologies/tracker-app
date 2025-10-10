<script setup lang="ts">
import { ref, computed } from 'vue';
import { useViewPreference } from '~/composables/useViewPreference';
import type { ViewMode, DiaryLayout } from '~/composables/useViewPreference';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
}>();

// Auth-related
const supabase = useSupabaseClient()
const user = useSupabaseUser()
const toast = useToast()
const signingOut = ref(false)
const { resendVerificationEmail, isEmailVerificationRequired } = useEmailVerificationToast()
const resendingEmail = ref(false)

const activeCategory = ref<string>('general');

const categories = [
  { value: 'general', label: 'General' },
  { value: 'appearance', label: 'Appearance' },
  { value: 'view', label: 'View' },
  { value: 'account', label: 'Account' }
] as const;

const {
  mode,
  setMode,
  showMonthFlowWeekSeparator,
  setMonthFlowWeekSeparator,
  diaryLayout,
  setDiaryLayout
} = useViewPreference();

const monthFlowWeekDividers = computed({
  get: () => showMonthFlowWeekSeparator.value,
  set: value => setMonthFlowWeekSeparator(value)
});

const handleClose = () => {
  emit('update:open', false);
  emit('close');
};

const open = computed({
  get: () => props.open,
  set: (value) => {
    emit('update:open', value);
  }
});

const handleSignOut = async () => {
  signingOut.value = true;
  
  try {
    const { error } = await supabase.auth.signOut();
    
    if (error) throw error;
    
    // Close the modal
    handleClose();
    
    // Show success toast
    toast.add({
      title: 'Signed out successfully',
      description: 'You have been signed out of your account',
      color: 'success',
      icon: 'i-lucide-check-circle',
    });
    
    // Redirect to login page
    await navigateTo('/login');
    
  } catch (error: any) {
    toast.add({
      title: 'Sign out failed',
      description: error.message || 'Failed to sign out. Please try again.',
      color: 'error',
      icon: 'i-lucide-x-circle',
    });
  } finally {
    signingOut.value = false;
  }
};

const handleResendVerification = async () => {
  resendingEmail.value = true;
  try {
    await resendVerificationEmail();
  } finally {
    resendingEmail.value = false;
  }
};
</script>

<template>
  <UModal v-model:open="open" size="2xl">
    <template #content>
      <UCard>
        <div class="flex gap-6">
          <!-- Sidebar navigation -->
          <div class="w-40 flex-shrink-0 space-y-1">
            <UButton
              v-for="category in categories"
              :key="category.value"
              :variant="activeCategory === category.value ? 'soft' : 'ghost'"
              color="neutral"
              size="sm"
              block
              class="justify-start text-sm"
              @click="activeCategory = category.value"
            >
              {{ category.label }}
            </UButton>
          </div>

          <!-- Vertical divider -->
          <div class="w-px bg-gray-200 dark:bg-gray-700" />

          <!-- Content area -->
          <div class="flex-1 min-h-[300px]">
            <div v-if="activeCategory === 'general'">
              <div class="space-y-3">
                <h4 class="text-sm font-semibold text-default">General Settings</h4>
                <p class="text-sm text-muted">General settings coming soon...</p>
              </div>
            </div>

            <div v-else-if="activeCategory === 'appearance'">
              <div class="space-y-3">
                <h4 class="text-sm font-semibold text-default">Appearance</h4>
                <p class="text-sm text-muted">Theme and appearance options coming soon...</p>
              </div>
            </div>

            <div v-else-if="activeCategory === 'view'">
              <div class="space-y-6">
                <div class="space-y-3">
                  <h4 class="text-sm font-semibold text-default">Diary</h4>

                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Layout</p>
                    </div>
                    <URadioGroup
                      :model-value="diaryLayout"
                      :items="[
                        { label: 'Calendar', value: 'calendar' },
                        { label: 'Month Flow', value: 'month-flow' },
                        { label: 'Week Flow', value: 'week-flow' }
                      ]"
                      @update:model-value="(val) => setDiaryLayout(val as DiaryLayout)"
                    />
                  </div>
                  
                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Default scroll</p>
                    </div>
                    <URadioGroup
                      :model-value="mode"
                      :items="[
                        { label: 'Most Recent', value: 'recent' },
                        { label: 'No Scroll', value: 'none' }
                      ]"
                      @update:model-value="(val) => setMode(val as ViewMode)"
                    />
                  </div>

                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Month Flow dividers</p>
                      <USwitch v-model="monthFlowWeekDividers" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-else-if="activeCategory === 'data'">
              <div class="space-y-3">
                <h4 class="text-sm font-semibold text-default">Data Management</h4>
                <p class="text-sm text-muted">Data management options coming soon...</p>
              </div>
            </div>

            <div v-else-if="activeCategory === 'account'">
              <div class="space-y-6">
                <div class="space-y-3">
                  <h4 class="text-sm font-semibold text-default">Account Settings</h4>
                  
                  <!-- User Info -->
                  <div v-if="user" class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <p class="text-sm font-medium text-default">Signed in as</p>
                    </div>
                    <p class="text-sm text-muted">{{ user.email }}</p>
                    <p v-if="user.email_confirmed_at" class="text-xs text-muted flex items-center gap-1">
                      <UIcon name="i-lucide-check-circle" class="h-3 w-3 text-success" />
                      Email verified
                    </p>
                    <p v-else class="text-xs text-warning flex items-center gap-1">
                      <UIcon name="i-lucide-alert-circle" class="h-3 w-3" />
                      Email not verified
                    </p>
                  </div>

                  <!-- Email Verification -->
                  <div v-if="isEmailVerificationRequired" class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <div>
                        <p class="text-sm font-medium text-default">Email Verification</p>
                        <p class="text-xs text-muted">Please verify your email address</p>
                      </div>
                      <UButton
                        color="warning"
                        variant="outline"
                        size="sm"
                        :loading="resendingEmail"
                        @click="handleResendVerification"
                      >
                        Resend Email
                      </UButton>
                    </div>
                  </div>

                  <!-- Sign Out -->
                  <div class="space-y-2 rounded-lg border border-default/60 bg-default/40 p-4">
                    <div class="flex items-center justify-between gap-4">
                      <div>
                        <p class="text-sm font-medium text-default">Sign Out</p>
                        <p class="text-xs text-muted">Sign out of your account</p>
                      </div>
                      <UButton
                        color="error"
                        variant="outline"
                        size="sm"
                        :loading="signingOut"
                        @click="handleSignOut"
                      >
                        Sign Out
                      </UButton>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </UCard>
    </template>
  </UModal>
</template>
