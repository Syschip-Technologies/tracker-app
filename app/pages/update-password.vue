<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { z } from 'zod';

definePageMeta({
  layout: false,
  ssr: false
});

const supabase = useSupabaseClient();
const toast = useToast();
const goToLogin = () => { void navigateTo('/login'); };

const isInvalidSessionError = (value: unknown) => {
  const message = String((value as any)?.message ?? value ?? '');
  const stack = String((value as any)?.stack ?? '');
  const haystack = `${message}\n${stack}`;
  return /Unexpected token\s*</i.test(haystack) || /not valid JSON/i.test(haystack);
};

const safeGetSession = async () => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session ?? null;
  } catch (error) {
    if (isInvalidSessionError(error)) {
      return null;
    }
    throw error;
  }
};

// Use unified auth flow composable
const {
  authError,
  linkState,
  checkUrlErrors,
  normalizeAuthError,
  setError,
  clearError
} = useAuthFlow();

const loading = ref(false);
const formError = ref(''); // Form-specific errors (validation, update failures)
const success = ref(false);
const validatingLink = ref(true); // Show loading state while waiting for PASSWORD_RECOVERY event

const LINK_TIMEOUT_MS = 5 * 60 * 1000;
let linkTimeout: ReturnType<typeof setTimeout> | null = null;

// Display error - combines link errors and form errors
const displayError = computed(() => {
  if (formError.value) return formError.value;
  if (authError.value) return authError.value.message;
  return '';
});

// Display link error separately for the invalid link UI
const displayLinkError = computed(() => {
  return authError.value?.type === 'link' ? authError.value.message : '';
});

// Note: link state management handled by useAuthFlow composable
const formReady = computed(() => linkState.value === 'valid');

// Password validation schema - matches login.vue implementation
const updatePasswordSchema = z.object({
  password: z.preprocess(
    (val) => val || '',
    z.string()
      .min(1, 'Password is required')
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Password must contain at least one number')
  ),
  confirmPassword: z.preprocess(
    (val) => val || '',
    z.string().min(1, 'Please confirm your password')
  ),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

const clearLinkTimeout = () => {
  if (linkTimeout) {
    clearTimeout(linkTimeout);
    linkTimeout = null;
  }
};

const startLinkTimeout = () => {
  clearLinkTimeout();
  linkTimeout = setTimeout(() => {
    if (success.value) return;
    setError('This password reset link has expired. Request a new reset email to continue.', 'link');
    clearLinkTimeout();
  }, LINK_TIMEOUT_MS);
};

const fields = [
  {
    name: 'password',
    type: 'password' as const,
    label: 'New Password',
    placeholder: 'Enter your new password',
  },
  {
    name: 'confirmPassword', 
    type: 'password' as const,
    label: 'Confirm New Password',
    placeholder: 'Confirm your new password',
  },
];

const handleUpdatePassword = async (event?: any) => {
  if (!formReady.value) {
    setError('This password reset link is no longer valid. Request a new reset email to continue.', 'link');
    return;
  }

  loading.value = true;
  formError.value = '';
  clearError();

  try {
    const password = String(event?.data?.password ?? '')

    const { data, error: updateError } = await supabase.auth.updateUser({
      password,
    });

    if (updateError) throw updateError;

    if (data?.user) {
      success.value = true;
      clearLinkTimeout();
      
      toast.add({
        title: 'Password updated',
        description: 'Your password has been successfully updated',
        color: 'success',
        icon: 'i-lucide-check-circle',
      });

      // Redirect after short delay
      setTimeout(() => {
        navigateTo('/app');
      }, 2000);
    } else {
      throw new Error('Failed to update password - no user data returned');
    }
  } catch (err: any) {
    formError.value = normalizeAuthError(err, 'Failed to update password');
  } finally {
    loading.value = false;
  }
};

let authSubscription: { unsubscribe: () => void } | null = null;

// Password recovery validation
// With PKCE flow, Supabase creates a session when user clicks the reset link
// The PASSWORD_RECOVERY event might fire before our component mounts, so we can't rely on it
// Instead, we check if user has an active session - if they do, they can update their password
onMounted(async () => {
  // Check for URL errors first
  checkUrlErrors('password-reset');

  // Check if user already has a session (from password recovery flow)
  const session = await safeGetSession();
  
  if (session) {
    // User has a session and landed on /update-password page
    // This is a valid password recovery flow - allow password update
    linkState.value = 'valid';
    validatingLink.value = false;
    clearError();
    startLinkTimeout();
  } else {
    // No session - listen for PASSWORD_RECOVERY event in case it's about to fire
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        // User is in password recovery mode, can proceed
        linkState.value = 'valid';
        clearError();
        validatingLink.value = false;
        startLinkTimeout();
      } else if (event === 'SIGNED_OUT') {
        // If signed out during this flow, redirect to login
        clearLinkTimeout();
        navigateTo('/login');
      }
    });
    authSubscription = authListener.subscription;

    // Give Supabase time to fire PASSWORD_RECOVERY event
    // If no event fires and no session within 2 seconds, link is expired
    setTimeout(() => {
      validatingLink.value = false;
      if (linkState.value !== 'valid' && !authError.value) {
        setError('This password reset link is invalid or has expired. Request a new reset email to continue.', 'link');
      }
    }, 2000);

  }
});

onUnmounted(() => {
  authSubscription?.unsubscribe();
  authSubscription = null;
  clearLinkTimeout();
});
</script>

<template>
  <AuthShell
    title="Choose a new password"
    description="Create a strong password you don’t use anywhere else."
    back-label="Log in"
    :show-brand="false"
    compact
    @back="goToLogin"
  >
    <AuthCard>
      <div v-if="validatingLink" class="flex flex-col items-center justify-center gap-3 py-10" role="status">
        <UIcon name="i-lucide-loader-circle" class="size-7 animate-spin text-[color:var(--auth-primary)]" />
        <p class="text-sm text-[color:var(--auth-text-muted)]">Checking your reset link…</p>
      </div>

      <div v-else class="space-y-4">
        <UAlert
          v-if="displayError && !success && formReady"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="displayLinkError || displayError"
          class="!rounded-xl !border !border-[color-mix(in_srgb,var(--auth-error)_24%,var(--auth-border))] !bg-[var(--auth-error-soft)] !text-[var(--auth-error)]"
        />

        <div v-if="success" class="py-7 text-center" role="status">
          <div class="mx-auto grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-700">
            <UIcon name="i-lucide-check" class="size-7" />
          </div>
          <h2 class="mt-4 font-display text-xl font-bold">Password updated</h2>
          <p class="mt-1 text-sm text-[color:var(--auth-text-muted)]">Your account is secure. Opening your journal…</p>
        </div>

        <div v-else-if="!formReady" class="space-y-4 text-center">
          <p class="text-sm leading-relaxed text-[color:var(--auth-text-muted)]">
            This reset link can no longer be used. Request a fresh one to continue.
          </p>
          <UButton block color="primary" variant="solid" size="xl" class="min-h-[3.125rem] rounded-[0.875rem] bg-[var(--auth-primary)] font-bold text-white shadow-[0_10px_20px_-14px_rgb(37_99_235/0.7)] hover:bg-[var(--auth-primary-hover)] focus-visible:bg-[var(--auth-primary-hover)]" to="/forgot-password">
            Request another link
          </UButton>
        </div>

        <UAuthForm
          v-else
          :fields="fields"
          :schema="updatePasswordSchema"
          :submit="{ label: 'Update password', loading, color: 'primary', variant: 'solid', size: 'xl', class: 'min-h-[3.125rem] rounded-[0.875rem] bg-[var(--auth-primary)] font-bold text-white shadow-[0_10px_20px_-14px_rgb(37_99_235/0.7)] hover:bg-[var(--auth-primary-hover)] focus-visible:bg-[var(--auth-primary-hover)]' }"
          @submit="handleUpdatePassword"
        />
      </div>
    </AuthCard>
  </AuthShell>
</template>
