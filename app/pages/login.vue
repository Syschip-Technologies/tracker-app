<script setup lang="ts">
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import type { PluginListenerHandle } from '@capacitor/core';
import { useToast } from '@nuxt/ui/composables/useToast';
import { onBeforeUnmount, onMounted } from 'vue';
import { z } from 'zod';
import { clearDemoClientCaches, resetDemoStores } from '#imports';

type AuthFormSubmitEvent = { data?: Record<string, unknown> };
type AuthTab = 'login' | 'signup';

definePageMeta({
  layout: false,
  middleware: 'guest'
});

const supabase = useSupabaseClient();
const user = useSupabaseUser();
const session = useSupabaseSession();
const {
  ready: authBootstrapReady,
  resolving: authResolving,
  ssrPending,
  serviceUnavailable
} = useAuthBootstrap();
const route = useRoute();
const toast = useToast();
const { normalizeAuthError, authServiceUnavailableMessage } = useAuthFlow();
const OAUTH_POPUP_SIGNAL_KEY = 'tracker.auth.oauth.result';
const NATIVE_AUTH_CALLBACK_URL = 'allmydays://auth/callback';
const authRedirectTarget = computed(() => sanitizeAuthRedirect(route.query.redirect));

const nativeOAuthCompleting = ref(false);
const isNativeRuntime = computed(() => isCapacitorNativeRuntime());
const shouldHoldLoginScreen = computed(() => {
  if (nativeOAuthCompleting.value) {
    return true;
  }

  if (authResolving.value || ssrPending.value) {
    return true;
  }

  if (isNativeRuntime.value && !authBootstrapReady.value) {
    return true;
  }

  return isNativeRuntime.value && (!!user.value || !!session.value);
});

watch([authBootstrapReady, user, session], ([ready]) => {
  if (!import.meta.client) {
    return;
  }

  if (isCapacitorNativeRuntime() && nativeOAuthCompleting.value) {
    return;
  }

  if (ready && (user.value || session.value)) {
    void navigateTo(authRedirectTarget.value, { replace: true });
  }
}, { immediate: true });

const activeTab = ref<AuthTab>(route.query.tab === 'signup' ? 'signup' : 'login');

watch(() => route.query.tab, (tab) => {
  activeTab.value = tab === 'signup' ? 'signup' : 'login';
});

const loading = ref(false);
const demoLoading = ref(false);
const error = ref('');
const success = ref('');

const currentEmail = ref('');
const forgotPasswordError = ref('');
const signInForm = useTemplateRef<{ formRef?: { clear?: () => void }; state?: Record<string, unknown> }>('signInForm');
let oauthPopupMonitor: number | null = null;
let nativeAuthUrlListener: PluginListenerHandle | null = null;
let nativeBrowserListener: PluginListenerHandle | null = null;
let nativeAuthCallbackInFlight: string | null = null;
const NATIVE_AUTH_CALLBACK_SEEN_KEY = 'tracker.auth.native.callback.seen';
const NATIVE_AUTH_PENDING_KEY = 'tracker.auth.native.pending';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isNativeAuthCallbackUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'allmydays:' && parsed.host === 'auth' && parsed.pathname.replace(/\/+$/, '') === '/callback';
  } catch {
    return false;
  }
};

const getNativeAuthParams = (url: string) => {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  if (parsed.hash.startsWith('#')) {
    const hashParams = new URLSearchParams(parsed.hash.slice(1));
    hashParams.forEach((value, key) => {
      if (!params.has(key)) {
        params.set(key, value);
      }
    });
  }
  return params;
};

const getNativeCallbackKey = (url: string) => {
  const params = getNativeAuthParams(url);
  return params.get('code') || params.get('access_token') || params.get('error') || url;
};

const wasNativeCallbackHandled = (key: string) => {
  if (!import.meta.client) {
    return false;
  }

  try {
    return sessionStorage.getItem(NATIVE_AUTH_CALLBACK_SEEN_KEY) === key;
  } catch {
    return false;
  }
};

const markNativeCallbackHandled = (key: string) => {
  if (!import.meta.client) {
    return;
  }

  try {
    sessionStorage.setItem(NATIVE_AUTH_CALLBACK_SEEN_KEY, key);
  } catch {
    // ignore unavailable storage
  }
};

const setNativeAuthPending = () => {
  if (!import.meta.client) {
    return;
  }

  try {
    sessionStorage.setItem(NATIVE_AUTH_PENDING_KEY, String(Date.now()));
  } catch {
    // ignore unavailable storage
  }
};

const clearNativeAuthPending = () => {
  if (!import.meta.client) {
    return;
  }

  try {
    sessionStorage.removeItem(NATIVE_AUTH_PENDING_KEY);
  } catch {
    // ignore unavailable storage
  }
};

const hasNativeAuthPending = () => {
  if (!import.meta.client) {
    return false;
  }

  try {
    return !!sessionStorage.getItem(NATIVE_AUTH_PENDING_KEY);
  } catch {
    return false;
  }
};

const isPkceVerifierMissingError = (value: unknown) => {
  const message = String((value as any)?.message ?? value ?? '');
  return /pkce code verifier.*not found|code verifier.*not found/i.test(message);
};

const closeNativeBrowser = async () => {
  try {
    await Browser.close();
  } catch {
    // Browser may already be closed by the platform after the deep link opens.
  }
};

const finishNativeAuthSuccess = async () => {
  await closeNativeBrowser();
  // Give the native browser dismissal and WebView paint a short transition beat.
  await wait(180);
  await navigateTo(authRedirectTarget.value, { replace: true });
};

const handleNativeAuthCallback = async (url: string) => {
  if (!isNativeAuthCallbackUrl(url)) {
    return;
  }

  const callbackKey = getNativeCallbackKey(url);
  if (wasNativeCallbackHandled(callbackKey) || nativeAuthCallbackInFlight === callbackKey) {
    return;
  }

  loading.value = true;
  nativeOAuthCompleting.value = true;
  nativeAuthCallbackInFlight = callbackKey;
  error.value = '';

  try {
    const params = getNativeAuthParams(url);
    const errorCode = params.get('error_code') || params.get('error');
    if (errorCode) {
      throw new Error(params.get('error_description') || errorCode);
    }

    const code = params.get('code');
    if (code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
      markNativeCallbackHandled(callbackKey);
      clearNativeAuthPending();
      await finishNativeAuthSuccess();
      return;
    }

    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (accessToken && refreshToken) {
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
      });
      if (sessionError) throw sessionError;
      markNativeCallbackHandled(callbackKey);
      clearNativeAuthPending();
      await finishNativeAuthSuccess();
      return;
    }

    throw new Error('Sign-in did not return a usable session. Please try again.');
  } catch (err) {
    if (isPkceVerifierMissingError(err) && !hasNativeAuthPending()) {
      markNativeCallbackHandled(callbackKey);
      await closeNativeBrowser();
      return;
    }

    error.value = normalizeAuthError(err, 'Failed to finish Google sign-in');
    clearNativeAuthPending();
    await closeNativeBrowser();
  } finally {
    nativeAuthCallbackInFlight = null;
    nativeOAuthCompleting.value = false;
    loading.value = false;
  }
};

const handleOAuthResult = (payload?: { type?: string; status?: string; message?: string } | null) => {
  if (payload?.type !== 'supabase:auth:oauth') {
    return;
  }

  loading.value = false;
  if (oauthPopupMonitor) {
    clearInterval(oauthPopupMonitor);
    oauthPopupMonitor = null;
  }

  if (payload.status === 'success') {
    void navigateTo(authRedirectTarget.value, { replace: true });
  } else if (payload.status === 'error' && payload.message) {
    error.value = payload.message;
  } else {
    error.value = 'Sign-in was cancelled. Please try again.';
  }
};

const handleAuthMessage = (event: MessageEvent<{ type?: string; status?: string; message?: string }>) => {
  if (event.origin !== window.location.origin) {
    return;
  }

  handleOAuthResult(event.data);
};

const handleAuthStorage = (event: StorageEvent) => {
  if (event.key !== OAUTH_POPUP_SIGNAL_KEY || !event.newValue) {
    return;
  }

  try {
    handleOAuthResult(JSON.parse(event.newValue) as { type?: string; status?: string; message?: string });
  } catch {
    // ignore malformed values
  } finally {
    try {
      localStorage.removeItem(OAUTH_POPUP_SIGNAL_KEY);
    } catch {
      // ignore
    }
  }
};

onMounted(() => {
  if (import.meta.client) {
    window.addEventListener('message', handleAuthMessage);
    window.addEventListener('storage', handleAuthStorage);
  }

  if (isCapacitorNativeRuntime()) {
    void App.addListener('appUrlOpen', (event) => {
      void handleNativeAuthCallback(event.url);
    }).then((listener) => {
      nativeAuthUrlListener = listener;
    });

    void Browser.addListener('browserFinished', () => {
      if (!nativeOAuthCompleting.value) {
        clearNativeAuthPending();
        loading.value = false;
      }
    }).then((listener) => {
      nativeBrowserListener = listener;
    });

    void App.getLaunchUrl().then((launchUrl) => {
      if (launchUrl?.url) {
        void handleNativeAuthCallback(launchUrl.url);
      }
    });
  }
});

onBeforeUnmount(() => {
  if (import.meta.client) {
    window.removeEventListener('message', handleAuthMessage);
    window.removeEventListener('storage', handleAuthStorage);
  }

  void nativeAuthUrlListener?.remove();
  nativeAuthUrlListener = null;
  void nativeBrowserListener?.remove();
  nativeBrowserListener = null;
});

// Handler to update email and clear forgot password error
const handleEmailUpdate = (val: unknown) => {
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

const handleSignIn = async (event: AuthFormSubmitEvent) => {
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

    await navigateTo(authRedirectTarget.value, { replace: true });
  } catch (err) {
    error.value = normalizeAuthError(err, 'Failed to sign in');
  } finally {
    loading.value = false;
  }
};

const handleSignUp = async (event: AuthFormSubmitEvent) => {
  // Clear all previous error and success states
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

    const confirmationUrl = new URL('/confirm', window.location.origin);
    confirmationUrl.searchParams.set('source', 'signup');
    if (authRedirectTarget.value !== '/app') {
      confirmationUrl.searchParams.set('redirect', authRedirectTarget.value);
    }
    const confirmationQuery = {
      source: 'signup',
      ...(authRedirectTarget.value !== '/app'
        ? { redirect: authRedirectTarget.value }
        : {})
    };

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Include a source flag so our confirmation page can render the signup variant
        emailRedirectTo: confirmationUrl.toString(),
      },
    });

    if (signUpError) throw signUpError;

    // If confirmation is required, move user into our verification page flow
    if (signUpData?.user && !signUpData.user.email_confirmed_at) {
      try {
        sessionStorage.setItem('pendingVerificationEmail', email)
      } catch (storageError) {
        console.warn('Failed to store pending verification email', storageError)
      }
      await navigateTo({ path: '/confirm', query: confirmationQuery })
      return
    }

    // Auto-confirmed (rare). Route straight to the app.
    if (signUpData?.user?.email_confirmed_at) {
      await navigateTo(authRedirectTarget.value, { replace: true })
      return
    }

    // Fallback: navigate to verification page
    await navigateTo({ path: '/confirm', query: confirmationQuery })
  } catch (err) {
    error.value = normalizeAuthError(err, 'Failed to sign up');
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
  const form = signInForm.value?.formRef;
  form?.clear?.();

  // Get the current email from the form state
  let email = currentEmail.value?.trim() || '';

  // If currentEmail is empty, try to get from form instance
  if (!email && signInForm.value?.state) {
    const formState = signInForm.value.state as Record<string, unknown>;
    const rawEmail = formState.email;
    if (typeof rawEmail === 'string') {
      email = rawEmail.trim();
    }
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
    toast.add({
      title: 'Password reset email sent',
      description: 'Check your email for the reset link',
      color: 'success',
      icon: 'i-lucide-check-circle',
    });
  } catch (err) {
    error.value = normalizeAuthError(err, 'Failed to send reset email');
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
    if (isCapacitorNativeRuntime()) {
      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: NATIVE_AUTH_CALLBACK_URL,
          skipBrowserRedirect: true,
          queryParams: {
            prompt: 'select_account'
          }
        }
      });

      if (oauthError) throw oauthError;
      if (!data?.url) {
        throw new Error('Unable to start Google sign-in. Please try again.');
      }

      setNativeAuthPending();
      await Browser.open({ url: data.url });
      return;
    }

    // In popup-based OAuth, mark the callback as a popup flow so the
    // confirmation page can immediately postMessage + close the window
    // without navigating to /app inside the popup.
    const callbackUrl = new URL('/confirm', window.location.origin);
    callbackUrl.searchParams.set('flow', 'oauth');
    callbackUrl.searchParams.set('popup', '1');
    if (authRedirectTarget.value !== '/app') {
      callbackUrl.searchParams.set('redirect', authRedirectTarget.value);
    }
    const redirectTo = callbackUrl.toString();
    const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        // Force Google to show the account chooser even if a session exists
        queryParams: {
          prompt: 'select_account'
        }
      }
    });

    if (oauthError) throw oauthError;

    if (!data?.url) {
      throw new Error('Unable to start Google sign-in. Please try again.');
    }

    const width = 480;
    const height = 620;
    const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
    const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);

    const popup = window.open(
      data.url,
      'tracker-auth-popup',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes,status=no`
    );

    if (!popup) {
      throw new Error('Please allow pop-ups to continue with Google sign-in.');
    }

    popup.focus();

    if (oauthPopupMonitor) {
      clearInterval(oauthPopupMonitor);
      oauthPopupMonitor = null;
    }
    oauthPopupMonitor = window.setInterval(() => {
      if (popup.closed && oauthPopupMonitor) {
        clearInterval(oauthPopupMonitor);
        oauthPopupMonitor = null;
        loading.value = false;
      }
    }, 600);
  } catch (err) {
    error.value = normalizeAuthError(err, 'Failed to sign in with Google');
    clearNativeAuthPending();
    if (oauthPopupMonitor) {
      clearInterval(oauthPopupMonitor);
      oauthPopupMonitor = null;
    }
    loading.value = false;
  }
};

const tabs = [
  { label: 'Log in', value: 'login' as const },
  { label: 'Sign up', value: 'signup' as const }
];
const authFormValidateOn: Array<'input' | 'blur' | 'change' | 'focus'> = [];
const authFormSeparator = {
  label: 'or',
  ui: {
    border: 'border-[color:var(--login-auth-divider)]'
  }
};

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
    color: 'primary' as const,
    variant: 'subtle' as const,
    size: 'lg' as const,
    class: 'login-auth-action py-3',
    onClick: handleGoogleSignIn,
  },
];

watch(activeTab, () => {
  error.value = '';
  success.value = '';
  forgotPasswordError.value = '';
  currentEmail.value = '';
});

async function tryDemo() {
  if (demoLoading.value) return;
  error.value = '';
  demoLoading.value = true;
  resetDemoStores();
  clearDemoClientCaches();
  try {
    const response = await $fetch<{ redirectTo?: string }>(`/api/demo/start`, {
      method: 'POST',
      credentials: 'include'
    });
    const target = response.redirectTo || '/app/journal?demo=1';
    await navigateTo(target, { replace: true });
  } catch (err) {
    // Always show a generic message; hide server internals
    error.value = 'Could not start the demo. Please try again.';
    if (import.meta.dev) console.warn('[demo] start failed', err);
  } finally {
    demoLoading.value = false;
  }
}
</script>

<template>
  <div class="min-h-screen bg-default text-default flex items-center justify-center p-4">
    <div v-if="shouldHoldLoginScreen" class="login-flow-card home-dashboard-card flex flex-col items-center gap-3 rounded-md px-6 py-5 text-center">
      <UIcon name="i-lucide-loader-circle" class="h-7 w-7 animate-spin text-primary" />
      <div class="text-sm font-medium text-default">Checking your session</div>
    </div>

    <div v-else class="w-full max-w-sm">
      <div class="text-center mb-8">
        <Logo class="mx-auto mb-4 h-12 w-12" />
        <h1 class="text-3xl font-bold text-default mb-2">Welcome to All My Days</h1>
        <p class="text-sm text-muted">Sign in to your account or create a new one</p>
      </div>

      <UCard
        :ui="{
          root: 'login-auth-card login-flow-card home-dashboard-card w-full overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
          header: 'relative',
          body: 'relative border-t border-[color:var(--login-auth-divider)]'
        }"
      >
        <template #header>
          <UTabs
            v-model="activeTab"
            :items="tabs"
            :content="false"
            color="primary"
            variant="pill"
            class="w-full"
            :ui="{
              list: 'login-auth-tabs-list w-full',
              trigger: 'flex-1 p-3'
            }"
          />
        </template>

        <UAlert
          v-if="serviceUnavailable"
          color="warning"
          variant="subtle"
          title="Auth service unreachable"
          :description="authServiceUnavailableMessage"
          class="mb-4"
        />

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
          <div v-if="activeTab === 'login'" key="signin" class="space-y-4">
            <UAuthForm
              ref="signInForm"
              :fields="signInFields"
              :providers="providers"
              :separator="authFormSeparator"
              :schema="signInSchema"
              :validate-on="authFormValidateOn"
              :submit="{ label: 'Sign in', loading, color: 'primary', variant: 'subtle', size: 'lg', class: 'login-auth-action py-3' }"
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
              :separator="authFormSeparator"
              :schema="signUpSchema"
              :validate-on="authFormValidateOn"
              :submit="{ label: 'Create account', loading, color: 'primary', variant: 'subtle', size: 'lg', class: 'login-auth-action py-3' }"
              @submit="handleSignUp"
            />
          </div>
        </Transition>

      </UCard>

      <!-- Independent Demo Card (simple, no slot dividers) -->
      <UCard
        :ui="{
          root: 'login-flow-card home-dashboard-card mt-4 w-full overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
          body: 'relative'
        }"
      >
        <div class="flex items-stretch gap-3">
          <UIcon name="i-lucide-flask-conical" class="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div class="min-w-0 flex-1">
            <h3 class="font-semibold mb-1">Try Demo</h3>
            <p class="text-sm text-muted">Explore the app with sample data.</p>
          </div>
          <div class="w-px shrink-0 bg-[color:var(--home-panel-divider)]" />
          <div class="flex shrink-0 items-center">
            <UButton
              color="primary"
              variant="subtle"
              class="login-auth-action justify-center px-3 py-2 text-center leading-tight"
              trailing-icon="i-lucide-arrow-right"
              size="sm"
              :loading="demoLoading"
              :disabled="loading || demoLoading"
              @click="tryDemo"
            >
              <span class="leading-tight">
                <span class="block">Load</span>
                <span class="block">Demo</span>
              </span>
            </UButton>
          </div>
        </div>
      </UCard>
    </div>

    <Transition
      enter-active-class="transition-opacity duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="nativeOAuthCompleting"
        class="fixed inset-0 z-50 flex items-center justify-center bg-default/95 backdrop-blur-sm"
      >
        <div class="flex flex-col items-center gap-3 text-center">
          <UIcon name="i-lucide-loader-circle" class="h-7 w-7 animate-spin text-primary" />
          <div class="text-sm font-medium text-default">Signing you in</div>
        </div>
      </div>
    </Transition>
  </div>
</template>
