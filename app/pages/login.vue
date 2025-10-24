<script setup lang="ts">
import { z } from 'zod';

definePageMeta({
  layout: false
});

const supabase = useSupabaseClient();
const user = useSupabaseUser();
const route = useRoute();

// Use unified auth flow composable
const { authError, checkUrlErrors, cleanUrl, toastSuccess } = useAuthFlow();

watch(user, (newUser) => {
  if (newUser) {
    console.log('User authenticated, redirecting to home:', newUser.email);
  navigateTo('/app');
  }
}, { immediate: true });

const activeTab = ref(0);

watchEffect(() => {
  if (route.query.tab === 'signup') {
    activeTab.value = 1;
  } else {
    activeTab.value = 0;
  }
});

const loading = ref(false);
const error = ref(''); // Form errors (validation, sign in failures)
const success = ref('');

const currentEmail = ref('');
const forgotPasswordError = ref(''); // Specific error for forgot password flow
const signInForm = useTemplateRef<any>('signInForm');
const oauthLoading = ref(false);
let oauthPopup: Window | null = null;
let oauthCheckInterval: number | null = null;

// Computed error message - combines URL errors and form errors
const displayError = computed(() => {
  // Prioritize form errors over URL errors
  if (error.value) return error.value;
  if (authError.value) return authError.value.message;
  return '';
});

// Handler to update email and clear forgot password error
const handleEmailUpdate = (val: any) => {
  const updated = typeof val === 'object' && val !== null ? (val as Record<string, unknown>) : {};
  if (typeof updated.email === 'string') {
    currentEmail.value = updated.email.trim();
    // Clear the forgot password error when user types in email field
    if (forgotPasswordError.value) {
      forgotPasswordError.value = '';
    }
  }
};

// Zod validation schemas with proper empty field handling
const signInSchema = z.object({
  email: z.preprocess(
    (val) => val || '',
    z.string().min(1, 'Email is required').email('Please enter a valid email address')
  ),
  password: z.preprocess(
    (val) => val || '',
    z.string().min(1, 'Password is required')
  ),
});

const signUpSchema = z.object({
  email: z.preprocess(
    (val) => val || '',
    z.string().min(1, 'Email is required').email('Please enter a valid email address')
  ),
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

const handleSignIn = async (event: any) => {
  // Clear all previous error and success states
  error.value = '';
  forgotPasswordError.value = '';
  success.value = '';
  loading.value = true;

  try {
    const parsed = signInSchema.safeParse(event?.data ?? {});
    if (!parsed.success) {
      error.value = parsed.error.issues.map((issue) => issue.message).join('\n');
      return;
    }

    const { email, password } = parsed.data;
    currentEmail.value = email;

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) throw signInError;
  } catch (err: any) {
    console.error('Sign in error:', err);
    
    const errorMessage = err.message || '';
    const errorCode = err.code || '';
    
    // Handle specific sign-in errors
    if (errorMessage.toLowerCase().includes('invalid login credentials') ||
        errorMessage.toLowerCase().includes('invalid email or password')) {
      error.value = 'Invalid email or password. Check your credentials or sign up if you don\'t have an account.';
    } else if (errorMessage.toLowerCase().includes('too many requests') ||
               errorMessage.toLowerCase().includes('rate limit')) {
      error.value = 'Too many login attempts. Please wait a moment and try again.';
    } else {
      error.value = errorMessage || 'Failed to sign in';
    }
  } finally {
    loading.value = false;
  }
};

const handleSignUp = async (event: any) => {
  error.value = '';
  forgotPasswordError.value = '';
  success.value = '';
  loading.value = true;

  try {
    const parsed = signUpSchema.safeParse(event?.data ?? {});
    if (!parsed.success) {
      error.value = parsed.error.issues.map((issue) => issue.message).join('\n');
      return;
    }

    const { email, password } = parsed.data;

    // Attempt signup - Supabase handles duplicate detection securely
    // Returns same response structure for new and existing users (anti-enumeration)
    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/confirm`,
      },
    });

    const duplicateSignupDetected = !!signUpError && (
      // Common duplicate wordings
      ['already registered', 'already exists', 'already been registered'].some((m) =>
        (signUpError.message || '').toLowerCase().includes(m)
      )
      // Or a generic 400 without obvious validation keywords
      || (
        (signUpError as any).status === 400 &&
        !/(password|weak|format|invalid|rate limit|disabled)/i.test(signUpError.message || '')
      )
    );

    if (duplicateSignupDetected) {
      console.log('Existing account detected on signup - sending magic link instead of creating a new user');

      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${window.location.origin}/confirm`,
        },
      });

      if (otpError) {
        console.error('Failed to send magic link for existing user:', otpError);
        throw otpError;
      }

      sessionStorage.setItem('pendingVerificationEmail', email);
      navigateTo('/confirm?source=signup');
      return;
    }

    if (signUpError) throw signUpError;

    console.log('Signup result:', {
      user: signUpData?.user?.email,
      userId: signUpData?.user?.id,
      hasSession: !!signUpData?.session,
      createdAt: signUpData?.user?.created_at,
      emailConfirmedAt: signUpData?.user?.email_confirmed_at,
    });

    // Handle response based on email confirmation settings
    if (signUpData?.user && !signUpData?.session) {
      // At this point Supabase may have:
      // - created a new (unverified) user, or
      // - returned a faux user for a duplicate signup (anti-enumeration)
      // To reliably support "existing account gets magic link", try OTP with shouldCreateUser=false.
      // If the user is new or unverified, GoTrue typically rejects with a descriptive error; we ignore it.

      try {
        const { error: otpAttemptError } = await supabase.auth.signInWithOtp({
          email,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: `${window.location.origin}/confirm`,
          },
        });

        if (!otpAttemptError) {
          console.log('Magic link dispatched (existing confirmed account).');
        } else {
          // Common cases we intentionally ignore to avoid leaking existence:
          // - user not found
          // - email not confirmed yet
          // - rate limits
          console.log('OTP attempt skipped (non-existing or unverified):', otpAttemptError.message || otpAttemptError.name);
        }
      } catch (otpUnexpectedErr) {
        console.warn('Unexpected OTP attempt error:', otpUnexpectedErr);
      }
      
      // Always redirect to confirm page regardless of user status (prevents enumeration)
      console.log('Redirecting to confirmation page - same flow for all users');
      
      // Store email in sessionStorage for the confirm page
      sessionStorage.setItem('pendingVerificationEmail', email);

      // Redirect to confirmation page - same UI for new and existing users
      navigateTo('/confirm?source=signup');
      return;
    }

  } catch (err: any) {
    console.error('Signup error:', err);

    // Handle signup errors with user-friendly messages
    const errorMessage = err.message || '';

    if (errorMessage.toLowerCase().includes('invalid email') ||
        errorMessage.toLowerCase().includes('email format')) {
      error.value = 'Please enter a valid email address.';
    } else if (errorMessage.toLowerCase().includes('password') &&
               (errorMessage.toLowerCase().includes('weak') ||
                errorMessage.toLowerCase().includes('strength'))) {
      error.value = 'Password is too weak. Please choose a stronger password.';
    } else if (errorMessage.toLowerCase().includes('rate limit') ||
               errorMessage.toLowerCase().includes('too many requests')) {
      error.value = 'Too many signup attempts. Please wait a moment and try again.';
    } else if (errorMessage.toLowerCase().includes('signup') &&
               errorMessage.toLowerCase().includes('disabled')) {
      error.value = 'Signups are currently disabled. Please contact support.';
    } else {
      // Generic error message - don't reveal specific account information
      error.value = errorMessage || 'Failed to sign up. Please try again.';
    }
  } finally {
    loading.value = false;
  }
};

const handleForgotPassword = async () => {
  // Clear all previous error and success states
  error.value = '';
  forgotPasswordError.value = '';
  success.value = '';

  // Try to clear form validation errors via formRef
  // UAuthForm only exposes formRef and state, not the full UForm API
  if (signInForm.value?.formRef) {
    // Access the underlying form component if possible
    const form = signInForm.value.formRef as any;
    if (form?.clear) {
      form.clear();
    }
  }

  // Get the current email from the form state
  let email = currentEmail.value?.trim() || '';
  
  // If currentEmail is empty, try to get from form instance
  if (!email && signInForm.value?.state) {
    const formState = signInForm.value.state as Record<string, any>;
    email = (formState.email ?? '').toString().trim();
  }

  // Validate email presence
  if (!email) {
    forgotPasswordError.value = 'Please enter your email in the email field above';
    return;
  }

  // Validate email format
  const emailSchema = z.string().email('Please enter a valid email address');
  const result = emailSchema.safeParse(email);
  if (!result.success) {
    forgotPasswordError.value = result.error.issues[0]?.message || 'Please enter a valid email address';
    return;
  }

  loading.value = true;

  try {
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/update-password`,
    });

    if (resetError) throw resetError;

    // Show toast notification
    toastSuccess(
      'Password reset requested',
      'If an account exists with this email, you will receive a password reset link'
    );
  } catch (err: any) {
    error.value = err.message || 'Failed to send reset email';
  } finally {
    loading.value = false;
  }
};

const handleGoogleSignIn = async () => {
  // Clear all previous error and success states
  error.value = '';
  forgotPasswordError.value = '';
  success.value = '';
  // Do not toggle global form loading for OAuth flows
  oauthLoading.value = true;

  try {
    const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/confirm`,
        queryParams: { prompt: 'select_account' },
        skipBrowserRedirect: true
      },
    });

    if (oauthError) throw oauthError;

    if (data?.url) {
      const w = 480;
      const h = 640;
      const dualScreenLeft = window.screenLeft !== undefined ? window.screenLeft : (window as any).screenX;
      const dualScreenTop = window.screenTop !== undefined ? window.screenTop : (window as any).screenY;
      const width = window.innerWidth || document.documentElement.clientWidth || screen.width;
      const height = window.innerHeight || document.documentElement.clientHeight || screen.height;
      const left = dualScreenLeft + (width - w) / 2;
      const top = dualScreenTop + (height - h) / 2;
      oauthPopup = window.open(
        data.url,
        'oauth-google',
        `scrollbars=yes,toolbar=0,location=0,status=0,menubar=0,width=${w},height=${h},top=${top},left=${left}`
      );

      // If popup was blocked, fallback to full redirect
      if (!oauthPopup) {
        oauthLoading.value = false;
        window.location.href = data.url;
        return;
      }

      // Poll popup closed to reset loading state
      oauthCheckInterval = window.setInterval(() => {
        try {
          if (!oauthPopup || oauthPopup.closed) {
            if (oauthCheckInterval) {
              clearInterval(oauthCheckInterval);
              oauthCheckInterval = null;
            }
            oauthPopup = null;
            oauthLoading.value = false;
          }
        } catch {
          // ignore cross-origin while popup navigates
        }
      }, 500);
    }
  } catch (err: any) {
    error.value = err.message || 'Failed to sign in with Google';
    oauthLoading.value = false;
  }
};

const tabs = [
  {
    label: 'Sign In',
  },
  {
    label: 'Sign Up',
  },
];

const signInFields = computed(() => [
  {
    name: 'email',
    type: 'text' as const,
    label: 'Email',
    placeholder: 'Enter your email',
    error: forgotPasswordError.value || undefined,
  },
  {
    name: 'password',
    type: 'password' as const,
    label: 'Password',
    placeholder: 'Enter your password',
    // We'll handle forgot password link separately in template
  },
]);

const signUpFields = [
  {
    name: 'email',
    type: 'text' as const,
    label: 'Email',
    placeholder: 'Enter your email',
  },
  {
    name: 'password',
    type: 'password' as const,
    label: 'Password',
    placeholder: 'Min 8 chars, uppercase, lowercase, number',
  },
  {
    name: 'confirmPassword',
    type: 'password' as const,
    label: 'Confirm Password',
    placeholder: 'Confirm your password',
  },
];

const providers = computed(() => [
  {
    label: 'Google',
    icon: 'i-simple-icons-google',
    color: 'neutral' as const,
    variant: 'subtle' as const,
    size: 'lg' as const,
    class: 'py-3',
    loading: oauthLoading.value,
    disabled: oauthLoading.value,
    onClick: handleGoogleSignIn,
  },
]);

watch(activeTab, () => {
  error.value = '';
  success.value = '';
  forgotPasswordError.value = '';
  currentEmail.value = '';
});

const handleGuestAccess = () => {
  navigateTo('/app?demo=true');
};

// Check for URL errors on mount
onMounted(() => {
  checkUrlErrors('login');

  // Clean URL if there were errors
  if (authError.value) {
    cleanUrl('/login');
  }

  // Listen for OAuth completion from popup
  const onMessage = async (e: MessageEvent) => {
    try {
      if (e.origin !== window.location.origin) return;
      if (e.data && e.data.type === 'supabase:auth:oauth' && e.data.status === 'success') {
        if (oauthCheckInterval) {
          clearInterval(oauthCheckInterval);
          oauthCheckInterval = null;
        }
        if (oauthPopup && !oauthPopup.closed) {
          try { oauthPopup.close(); } catch {}
        }
        oauthPopup = null;
        oauthLoading.value = false;
        // Session cookies should be set by now; navigate home
      navigateTo('/app');
      }
    } catch {}
  };
  window.addEventListener('message', onMessage);

  onUnmounted(() => {
    window.removeEventListener('message', onMessage);
    if (oauthCheckInterval) {
      clearInterval(oauthCheckInterval);
      oauthCheckInterval = null;
    }
    oauthPopup = null;
  });
});
</script>

<template>
  <div class="min-h-screen bg-default text-default flex items-center justify-center p-4">
    <div class="w-full max-w-sm">
      <div class="text-center mb-8">
        <h1 class="text-3xl font-bold text-default mb-2">Welcome</h1>
        <p class="text-sm text-muted">Sign in to your account or create a new one</p>
      </div>

      <UCard class="w-full">
        <template #header>
          <div class="flex gap-1 p-1 rounded-lg bg-muted/30">
            <button
              v-for="(tab, index) in tabs"
              :key="index"
              :class="[
                'flex-1 px-4 py-2 text-sm font-medium rounded-md transition-all duration-200',
                activeTab === index
                  ? 'bg-[var(--ui-primary)] text-[var(--ui-primary-foreground)] shadow-sm'
                  : 'text-[var(--ui-text-muted)] hover:text-[var(--ui-text)]'
              ]"
              @click="activeTab = index"
            >
              {{ tab.label }}
            </button>
          </div>
        </template>

        <UAlert
          v-if="displayError"
          color="error"
          variant="subtle"
          :title="displayError"
          class="mb-4"
        />

        <UAlert
          v-if="success"
          color="success"
          variant="subtle"
          :title="success"
          class="mb-4"
        />

        <Transition
          mode="out-in"
          enter-active-class="transition-all duration-200 ease-out"
          enter-from-class="opacity-0 translate-y-1"
          enter-to-class="opacity-100 translate-y-0"
          leave-active-class="transition-all duration-150 ease-in"
          leave-from-class="opacity-100 translate-y-0"
          leave-to-class="opacity-0 -translate-y-1"
        >
          <div v-if="activeTab === 0" key="signin" class="space-y-3">
            <UAuthForm
              ref="signInForm"
              :fields="signInFields"
              :providers="providers"
              :schema="signInSchema"
              :submit="{ label: 'Sign In', loading }"
              @submit="handleSignIn"
              @update:model-value="handleEmailUpdate"
            />

            <div class="flex justify-end -mt-1">
              <UButton
                variant="link"
                color="primary"
                size="sm"
                class="px-0 h-auto font-medium"
                :disabled="loading"
                @click="handleForgotPassword"
              >
                Forgot password?
              </UButton>
            </div>
          </div>

          <div v-else key="signup">
            <UAuthForm
              :fields="signUpFields"
              :providers="providers"
              :schema="signUpSchema"
              :submit="{ label: 'Create Account', loading }"
              @submit="handleSignUp"
            />
          </div>
        </Transition>
      </UCard>

      <!-- Guest Account Section -->
      <UCard
        class="mt-4"
        :ui="{ body: 'p-4' }"
      >
        <div class="flex items-center justify-between gap-4">
          <div class="flex items-center gap-3 flex-1">
            <UIcon
              name="i-lucide-eye"
              class="h-6 w-6 text-primary flex-shrink-0"
            />
            <div>
              <p class="text-sm font-medium text-default">Try Demo</p>
              <p class="text-sm text-muted">Explore with sample data</p>
            </div>
          </div>
          <UButton
            color="neutral"
            variant="soft"
            size="md"
            @click="handleGuestAccess"
          >
            Enter
          </UButton>
        </div>
      </UCard>
    </div>
  </div>
</template>
