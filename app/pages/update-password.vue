<script setup lang="ts">
import { z } from 'zod';

definePageMeta({
  layout: false
});

const supabase = useSupabaseClient();
const user = useSupabaseUser();
const route = useRoute();

const loading = ref(false);
const error = ref('');
const success = ref(false);

// Check if we have a valid recovery session
const hasRecoveryToken = computed(() => {
  return !!(route.query.type === 'recovery' || route.hash.includes('type=recovery'));
});

// Prevent direct URL access - must come from password reset email
if (!hasRecoveryToken.value && !user.value) {
  navigateTo('/login');
}

// Password validation schema
const updatePasswordSchema = z.object({
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

const fields = [
  {
    name: 'password',
    type: 'password',
    label: 'New Password',
    placeholder: 'Min 8 chars, uppercase, lowercase, number',
  },
  {
    name: 'confirmPassword',
    type: 'password',
    label: 'Confirm New Password',
    placeholder: 'Confirm your new password',
  },
];

const handleUpdatePassword = async (event: any) => {
  loading.value = true;
  error.value = '';

  try {
    const { password } = event.data;

    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });

    if (updateError) throw updateError;

    success.value = true;

    // Redirect to login after 2 seconds
    setTimeout(() => {
      navigateTo('/login');
    }, 2000);
  } catch (err: any) {
    error.value = err.message || 'Failed to update password';
  } finally {
    loading.value = false;
  }
};

// Handle auth state changes for PASSWORD_RECOVERY event
onMounted(() => {
  const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      // User is in password recovery mode, can proceed
    } else if (event === 'SIGNED_OUT') {
      // If signed out during this flow, redirect to login
      navigateTo('/login');
    }
  });

  onUnmounted(() => {
    authListener.subscription.unsubscribe();
  });
});
</script>

<template>
  <div class="min-h-screen bg-default text-default flex items-center justify-center p-4">
    <div class="w-full max-w-sm">
      <div class="text-center mb-8">
        <h1 class="text-3xl font-bold text-default mb-2">Reset Password</h1>
        <p class="text-sm text-muted">Enter your new password below</p>
      </div>

      <UCard class="w-full">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          :title="error"
          class="mb-4"
        />

        <UAlert
          v-if="success"
          color="success"
          variant="subtle"
          title="Password updated successfully!"
          description="Redirecting to login..."
          class="mb-4"
        />

        <UForm
          v-if="!success"
          :schema="updatePasswordSchema"
          @submit="handleUpdatePassword"
          class="space-y-4"
        >
          <UFormField
            v-for="field in fields"
            :key="field.name"
            :name="field.name"
            :label="field.label"
          >
            <UInput
              :type="field.type"
              :placeholder="field.placeholder"
              :disabled="loading"
            />
          </UFormField>

          <UButton
            type="submit"
            block
            :loading="loading"
            :disabled="loading"
          >
            Update Password
          </UButton>
        </UForm>

        <div v-if="!success" class="mt-6 text-center">
          <UButton
            variant="link"
            color="neutral"
            size="sm"
            to="/login"
          >
            Back to login
          </UButton>
        </div>
      </UCard>
    </div>
  </div>
</template>
