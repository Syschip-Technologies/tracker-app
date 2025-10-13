<script setup lang="ts">
import { useTemplateRef } from 'vue';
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
    navigateTo('/');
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
        errorMessage.toLowerCase().includes('invalid email or password') ||
        errorMessage.toLowerCase().includes('email not confirmed')) {
      error.value = 'Invalid email or password. Please check your credentials.';
    } else if (errorMessage.toLowerCase().includes('email not confirmed')) {
      error.value = 'Please check your email and confirm your account before signing in.';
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

    // Note: We'll detect existing users after the signup attempt
    // Supabase doesn't provide a direct way to check user existence to prevent enumeration

    // Attempt signup with metadata for custom email verification tracking
    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/confirm`,
        data: {
          email_verified: false
        }
      },
    });

    if (signUpError) throw signUpError;

    console.log('Signup result:', {
      user: signUpData?.user?.email,
      userId: signUpData?.user?.id,
      hasSession: !!signUpData?.session,
      userMetadata: signUpData?.user?.user_metadata,
      createdAt: signUpData?.user?.created_at,
      emailConfirmedAt: signUpData?.user?.email_confirmed_at,
      lastSignInAt: signUpData?.user?.last_sign_in_at
    });

    // Check if this is actually an existing user
    // For existing users trying to signup, Supabase behavior:
    // 1. Returns user object but no session
    // 2. Does NOT send confirmation email
    // 3. User created_at will be from the past (not now)
    if (signUpData?.user && !signUpData?.session) {
      const user = signUpData.user;
      const now = new Date();
      const createdAt = new Date(user.created_at || '');
      const timeDiffMinutes = (now.getTime() - createdAt.getTime()) / (1000 * 60);
      
      console.log('User creation time check:', {
        now: now.toISOString(),
        createdAt: createdAt.toISOString(),
        diffMinutes: timeDiffMinutes,
        hasLastSignIn: !!user.last_sign_in_at,
        emailConfirmed: !!user.email_confirmed_at
      });
      
      // If user was created more than 2 minutes ago, it's definitely an existing user
      // OR if they have a last_sign_in_at (indicates previous activity)
      // OR if their email is already confirmed (existing verified user)
      if (timeDiffMinutes > 2 || user.last_sign_in_at || user.email_confirmed_at) {
        console.log('Detected existing user attempting signup');
        error.value = 'This email is already registered. Please sign in instead or use a different email.';
        
        // Auto-switch to sign in tab and pre-fill email
        setTimeout(() => {
          suggestSignIn(email);
        }, 1500);
        return;
      }
      
      console.log('New user signup - email confirmation required. Redirecting to verification page...');

      // Store email in sessionStorage for the confirm page
      sessionStorage.setItem('pendingVerificationEmail', email);

      // Redirect to confirm page with source indicator
      navigateTo('/confirm?source=signup');
      return;
    }

    // Fallback for unexpected states
    if (signUpData?.session) {
      // Email confirmation is disabled - user is auto-logged in
      console.log('User signed up with session - email confirmation is disabled');
    } else {
      success.value = 'Account created! Check your email to verify.';
    }
  } catch (err: any) {
    console.error('Signup error:', err);
    console.error('Error message:', err.message);
    console.error('Error code:', err.code);
    console.error('Error status:', err.status);

    // Handle different types of signup errors
    const errorMessage = err.message || '';
    const errorCode = err.code || '';
    const errorStatus = err.status;
    
    // Get email from the parsed data if available
    const parsed = signUpSchema.safeParse(event?.data ?? {});
    const userEmail = parsed.success ? parsed.data.email : '';
    
    // Check for duplicate email errors - Supabase common error patterns
    if (errorStatus === 422 ||
        errorMessage.toLowerCase().includes('user already registered') ||
        errorMessage.toLowerCase().includes('already been registered') ||  
        errorMessage.toLowerCase().includes('user with this email already exists') ||
        errorMessage.toLowerCase().includes('email already exists') ||
        errorMessage.toLowerCase().includes('email address not authorized') ||
        errorMessage.toLowerCase().includes('user already exists') ||
        errorMessage.toLowerCase().includes('duplicate') ||
        errorCode === 'user_already_exists' ||
        errorCode === 'email_already_exists' ||
        errorCode === 'signup_disabled') {
      
      // Show specific message with action to switch to sign in
      error.value = 'This email is already registered. Please sign in instead or use a different email.';
      
      // Auto-switch to sign in tab and pre-fill email
      if (userEmail) {
        setTimeout(() => {
          suggestSignIn(userEmail);
        }, 1500); // Give user time to read the error message first
      }
      
    } else if (errorMessage.toLowerCase().includes('invalid email') || 
               errorMessage.toLowerCase().includes('email format')) {
      error.value = 'Please enter a valid email address.';
    } else if (errorMessage.toLowerCase().includes('password') && 
               (errorMessage.toLowerCase().includes('weak') || 
                errorMessage.toLowerCase().includes('strength'))) {
      error.value = 'Password is too weak. Please choose a stronger password.';
    } else if (errorMessage.toLowerCase().includes('rate limit') ||
               errorMessage.toLowerCase().includes('too many requests')) {
      error.value = 'Too many signup attempts. Please wait a moment and try again.';
    } else if (errorMessage.toLowerCase().includes('email not confirmed') ||
               errorMessage.toLowerCase().includes('email confirmation')) {
      error.value = 'Please check your email and confirm your account before signing in.';
    } else {
      // For any other errors, show the original message but make it user-friendly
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
  loading.value = true;

  try {
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/confirm`,
      },
    });

    if (oauthError) throw oauthError;
  } catch (err: any) {
    error.value = err.message || 'Failed to sign in with Google';
    loading.value = false;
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

const providers = [
  {
    label: 'Google',
    icon: 'i-simple-icons-google',
    color: 'neutral' as const,
    variant: 'subtle' as const,
    size: 'lg' as const,
    class: 'py-3',
    onClick: handleGoogleSignIn,
  },
];

watch(activeTab, () => {
  error.value = '';
  success.value = '';
  forgotPasswordError.value = '';
  currentEmail.value = '';
});

const handleGuestAccess = () => {
  navigateTo('/?demo=true');
};

// Helper to switch tabs and show helpful message
const suggestSignIn = (email: string) => {
  if (activeTab.value !== 0) {
    activeTab.value = 0; // Switch to sign in tab
    
    // Pre-fill the email in sign in form if possible
    setTimeout(() => {
      if (signInForm.value?.state) {
        const formState = signInForm.value.state as Record<string, any>;
        formState.email = email;
        currentEmail.value = email;
      }
    }, 100);
  }
};

// Check for URL errors on mount
onMounted(() => {
  checkUrlErrors('login');

  // Clean URL if there were errors
  if (authError.value) {
    cleanUrl('/login');
  }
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
                  ? 'bg-primary text-black shadow-sm'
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
          :actions="displayError.includes('already registered') && activeTab === 1 ? [
            {
              label: 'Switch to Sign In',
              color: 'primary',
              variant: 'outline',
              size: 'sm',
              onClick: () => { activeTab = 0 }
            }
          ] : undefined"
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
          <div v-if="activeTab === 0" key="signin" class="space-y-4">
            <UAuthForm
              ref="signInForm"
              :fields="signInFields"
              :providers="providers"
              :schema="signInSchema"
              :submit="{ label: 'Sign In', loading }"
              @submit="handleSignIn"
              @update:model-value="handleEmailUpdate"
            />

            <div class="flex justify-end -mt-2">
              <UButton
                variant="link"
                color="primary"
                size="sm"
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
      <UAlert
        color="neutral"
        variant="outline"
        class="mt-4"
        icon="i-lucide-eye"
        title="Try without signing up"
        description="Explore the app with sample data to see how it works."
        :actions="[
          {
            label: 'Continue as Guest',
            color: 'neutral',
            variant: 'soft',
            size: 'sm',
            onClick: handleGuestAccess
          }
        ]"
      />
    </div>
  </div>
</template>
