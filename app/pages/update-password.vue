<script setup lang="ts">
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
      try { await supabase.auth.signOut({ scope: 'local' as any }); } catch { /* ignore */ }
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
    console.log('Attempting to update password...');

    const { data, error: updateError } = await supabase.auth.updateUser({
      password,
    });

    console.log('UpdateUser response:', { data, error: updateError });

    if (updateError) throw updateError;

    if (data?.user) {
      console.log('Password updated successfully for user:', data.user.id);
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
        console.log('Redirecting to app...');
        navigateTo('/app');
      }, 2000);
    } else {
      console.error('No user data returned from updateUser');
      throw new Error('Failed to update password - no user data returned');
    }
  } catch (err: any) {
    console.error('Password update error:', err);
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
  console.log('UpdatePassword page mounted');
  
  // Check for URL errors first
  checkUrlErrors('password-reset');

  // Check if user already has a session (from password recovery flow)
  const session = await safeGetSession();
  
  console.log('Current session:', session ? 'exists' : 'none');
  console.log('Session user:', session?.user?.email);

  if (session) {
    // User has a session and landed on /update-password page
    // This is a valid password recovery flow - allow password update
    console.log('Password recovery session detected - allowing password update');
    linkState.value = 'valid';
    validatingLink.value = false;
    clearError();
    startLinkTimeout();
  } else {
    // No session - listen for PASSWORD_RECOVERY event in case it's about to fire
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      console.log('Auth state change during password recovery:', event);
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
    <div class="min-h-screen bg-default text-default flex items-center justify-center p-4">
    <div class="w-full max-w-sm space-y-8">
      <div class="space-y-2 text-center">
        <h1 class="text-3xl font-bold text-default">Reset Password</h1>
        <p class="text-sm text-muted">Choose a new password to secure your account.</p>
      </div>

      <UCard class="w-full">
        <div v-if="validatingLink" class="flex items-center justify-center py-12">
          <div class="flex flex-col items-center gap-3">
            <UIcon name="i-lucide-circle-dashed" class="h-7 w-7 text-primary animate-spin" />
            <p class="text-sm text-muted">Validating reset link…</p>
          </div>
        </div>

        <div v-else class="space-y-4">
          <UAlert
            v-if="displayLinkError && !success"
            color="error"
            variant="subtle"
            :title="displayLinkError"
          />

          <UAlert
            v-if="displayError && !displayLinkError"
            color="error"
            variant="subtle"
            :title="displayError"
          />

          <UAlert
            v-if="success"
            color="success"
            variant="subtle"
            title="Password updated!"
            description="You're all set—redirecting you now."
          />

          <div
            v-if="!success && !formReady"
            class="rounded-lg border border-default/60 bg-default/40 p-4 space-y-3 text-center"
          >
            <h3 class="text-sm font-semibold text-default">Link expired</h3>
            <p class="text-sm text-muted">
              Request a fresh reset email from the login screen to try again.
            </p>
            <UButton color="primary" block @click="goToLogin">
              Back to login
            </UButton>
          </div>

          <UAuthForm
            v-if="!success && formReady"
            :fields="fields"
            :schema="updatePasswordSchema"
            :submit="{ label: 'Update Password', loading }"
            @submit="handleUpdatePassword"
          />
        </div>
      </UCard>
    </div>
  </div>
</template>
