<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { z } from 'zod';
import { authErrorAlertClass, authPrimaryButtonClass, authSuccessToneClass } from '~/utils/authUi';

definePageMeta({
  layout: false,
  colorMode: 'dark',
  ssr: false
});

const supabase = useSupabaseClient();
const route = useRoute();
const toast = useToast();
const goToLogin = () => { void navigateTo('/login'); };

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
// The account this reset link was issued for. The password is only ever changed for this account,
// never for a session that happened to be signed in already (another account, another tab).
const recoveredUserId = ref<string | null>(null);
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

    const { data: { session } } = await supabase.auth.getSession();
    if (!recoveredUserId.value || session?.user?.id !== recoveredUserId.value) {
      setError('You signed in to a different account while resetting. Open the reset link from your email again.', 'link');
      linkState.value = 'error';
      return;
    }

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

const invalidLink = (message = 'This password reset link is invalid or has expired. Request a new reset email to continue.') => {
  setError(message, 'link');
  linkState.value = 'error';
  validatingLink.value = false;
};

// Reset links carry a token hash (see server/utils/email/supabaseHook.ts recoveryUrl). Verifying it
// here signs this browser in as the account being reset, replacing any other signed-in account,
// which is the expected result of following a reset link. A missing or failed token never falls
// back to an existing session.
onMounted(async () => {
  checkUrlErrors('password-reset');
  if (authError.value) {
    validatingLink.value = false;
    return;
  }

  const tokenHash = typeof route.query.token_hash === 'string' ? route.query.token_hash : '';
  if (!tokenHash || route.query.type !== 'recovery') {
    invalidLink('Open the password reset link from your email, or request a new one.');
    return;
  }

  try {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error || !data.session?.user?.id) throw error ?? new Error('No session');
    recoveredUserId.value = data.session.user.id;
    // The token is single-use; drop it from the address bar and history.
    void navigateTo({ path: '/update-password' }, { replace: true });
    linkState.value = 'valid';
    clearError();
    validatingLink.value = false;
    startLinkTimeout();
  } catch (err) {
    invalidLink(normalizeAuthError(err, 'This password reset link is invalid or has expired. Request a new reset email to continue.'));
  }
});

onUnmounted(() => {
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
        <UIcon name="i-lucide-loader-circle" class="size-7 animate-spin text-[var(--auth-primary)]" />
        <p class="text-sm text-[color:var(--auth-text-muted)]">Checking your reset link…</p>
      </div>

      <div v-else class="space-y-4">
        <UAlert
          v-if="displayError && !success && formReady"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="displayLinkError || displayError"
          :class="authErrorAlertClass"
        />

        <div v-if="success" class="py-7 text-center" role="status">
          <div class="mx-auto grid size-14 place-items-center rounded-full" :class="authSuccessToneClass">
            <UIcon name="i-lucide-check" class="size-7" />
          </div>
          <h2 class="mt-4 font-display text-xl font-bold">Password updated</h2>
          <p class="mt-1 text-sm text-[color:var(--auth-text-muted)]">Your account is secure. Opening your journal…</p>
        </div>

        <div v-else-if="!formReady" class="space-y-4 text-center">
          <p class="text-sm leading-relaxed text-[color:var(--auth-text-muted)]">
            This reset link can no longer be used. Request a fresh one to continue.
          </p>
          <UButton block color="primary" variant="solid" size="xl" :class="authPrimaryButtonClass" to="/forgot-password">
            Request another link
          </UButton>
        </div>

        <UAuthForm
          v-else
          :fields="fields"
          :schema="updatePasswordSchema"
          :submit="{ label: 'Update password', loading, color: 'primary', variant: 'solid', size: 'xl', class: authPrimaryButtonClass }"
          @submit="handleUpdatePassword"
        />
      </div>
    </AuthCard>
  </AuthShell>
</template>
