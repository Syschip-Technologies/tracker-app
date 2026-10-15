<script setup lang="ts">
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import type { PluginListenerHandle } from '@capacitor/core';
import { onBeforeUnmount, onMounted } from 'vue';
import { z } from 'zod';
import { authErrorAlertClass, authPrimaryButtonClass, authProviderPrimaryButtonClass } from '~/utils/authUi';
import { isAppleSignInCancel, markAppleOAuthStarted } from '~/utils/appleSignIn';

type AuthFormSubmitEvent = { data?: Record<string, unknown> };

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
const accountDeletionConfirmed = computed(() => route.query.accountDeleted === '1');
// Apple's TN3194 fallback: users can always remove the app from their Apple ID themselves.
const accountDeletionDescription = 'You have been signed out. Your account is no longer accessible, and permanent cleanup will continue safely in the background. If you used Sign in with Apple, you can also remove All My Days under Sign in with Apple in your Apple ID settings (or at account.apple.com).';
const { normalizeAuthError, authServiceUnavailableMessage } = useAuthFlow();
const { email: authDraftEmail, rememberEmail } = useAuthDraft();
const analyticsConsent = useAnalyticsConsent();
const appleSignIn = useAppleSignIn();
const legalLink = useLegalLink();
const OAUTH_POPUP_SIGNAL_KEY = 'tracker.auth.oauth.result';
const NATIVE_AUTH_CALLBACK_URL = 'allmydays://auth/callback';
const authRedirectTarget = computed(() => sanitizeAuthRedirect(route.query.redirect));

const nativeOAuthCompleting = ref(false);
const isNativeRuntime = computed(() => isCapacitorNativeRuntime());
const { signingOut } = useSignOut();
// Sign-in and sign-out show the clicked button's spinner, not a full-screen splash (owner, 2026-10-14).
// The splash only covers a launch whose existing session is still being resolved or redirected.
const shouldHoldLoginScreen = computed(() => {
  if (loading.value || signingOut.value) {
    return false;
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

  // Sign-out leaves the app before clearing the session (useSignOut); don't send it back.
  if (signingOut.value) {
    return;
  }

  if (ready && (user.value || session.value)) {
    void navigateTo(authRedirectTarget.value, { replace: true });
  }
}, { immediate: true });

const activeTab = ref(0);
const runtimePlatform = ref<'ios' | 'android' | 'web' | 'unknown'>('unknown');

const trackSignupCandidate = async (userId: string | null | undefined) => {
  // Session synchronization owns identity and the measurement handshake.
  if (!userId || analyticsConsent.ownerId.value !== userId) return;
  await analyticsConsent.adoptAnonymousChoiceForSignup();
};

watchEffect(() => {
  if (route.query.tab === 'signup') {
    activeTab.value = 1;
  } else {
    activeTab.value = 0;
  }
});

const loading = ref(false);
// Which control the shared loading state belongs to, so only that button spins.
const loadingProvider = ref<'google' | 'apple' | null>(null);
const oauthLoading = computed(() => loading.value && loadingProvider.value !== null);
const error = ref('');

const currentEmail = ref('');
const signUpPassword = ref('');
const passwordRequirementsRequested = ref(false);
const signInForm = useTemplateRef<{ state?: Record<string, unknown> }>('signInForm');

watchEffect(() => {
  const value = signInForm.value?.state?.email;
  if (typeof value === 'string') rememberEmail(value);
});

const rememberCurrentSignInEmail = () => {
  const stateValue = signInForm.value?.state?.email;
  const inputValue = document.querySelector<HTMLInputElement>('input[name="email"]')?.value;
  rememberEmail(inputValue || (typeof stateValue === 'string' ? stateValue : ''));
};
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
    sessionStorage.setItem(NATIVE_AUTH_PENDING_KEY, JSON.stringify({
      startedAt: Date.now(),
      signupCandidate: activeTab.value === 1
    }));
  } catch {
    // ignore unavailable storage
  }
};

const nativeAuthWasSignupCandidate = () => {
  if (!import.meta.client) return false;
  try {
    const pending = JSON.parse(sessionStorage.getItem(NATIVE_AUTH_PENDING_KEY) || 'null');
    return pending?.signupCandidate === true;
  } catch {
    return false;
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
  // The callback does not say which provider; keep the one this page started, if any.
  loadingProvider.value ??= 'google';
  nativeOAuthCompleting.value = true;
  nativeAuthCallbackInFlight = callbackKey;
  error.value = '';

  try {
    const signupCandidate = nativeAuthWasSignupCandidate();
    const params = getNativeAuthParams(url);
    const errorCode = params.get('error_code') || params.get('error');
    if (errorCode) {
      throw new Error(params.get('error_description') || errorCode);
    }

    const code = params.get('code');
    if (code) {
      const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
      await appleSignIn.captureOAuthCredential(data.session);
      if (signupCandidate) await trackSignupCandidate(data.session?.user?.id);
      markNativeCallbackHandled(callbackKey);
      clearNativeAuthPending();
      await finishNativeAuthSuccess();
      return;
    }

    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (accessToken && refreshToken) {
      const { data, error: sessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
      });
      if (sessionError) throw sessionError;
      if (signupCandidate) await trackSignupCandidate(data.session?.user?.id);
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

    error.value = normalizeAuthError(err, 'Failed to finish sign-in');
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

  if (oauthPopupMonitor) {
    clearInterval(oauthPopupMonitor);
    oauthPopupMonitor = null;
  }

  if (payload.status === 'success') {
    // The provider button keeps spinning until the app replaces this page.
    void navigateTo(authRedirectTarget.value, { replace: true });
    return;
  }
  loading.value = false;
  if (payload.status === 'error' && payload.message) {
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
  runtimePlatform.value = isCapacitorNativeRuntime()
    ? getCapacitorNativePlatform()
    : 'web';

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

const handleEmailUpdate = (val: unknown) => {
  const updated = typeof val === 'object' && val !== null ? (val as Record<string, unknown>) : {};
  if (typeof updated.email === 'string') {
    currentEmail.value = updated.email.trim();
    rememberEmail(updated.email);
  }
};

const handleSignUpUpdate = (val: unknown) => {
  const updated = typeof val === 'object' && val !== null ? (val as Record<string, unknown>) : {};
  if (typeof updated.email === 'string') rememberEmail(updated.email);
  signUpPassword.value = typeof updated.password === 'string' ? updated.password : '';
};

const handleFormInput = (event: Event, mode: 'signin' | 'signup') => {
  const target = event.target as HTMLInputElement | null;
  if (!target?.name) return;
  if (target.name === 'email') {
    currentEmail.value = target.value.trim();
    rememberEmail(target.value);
  }
  if (mode === 'signup' && target.name === 'password') {
    signUpPassword.value = target.value;
  }
};

const passwordStrength = computed(() => {
  const value = signUpPassword.value;
  return [value.length >= 8, /[A-Z]/.test(value), /[a-z]/.test(value), /[0-9]/.test(value)]
    .filter(Boolean).length;
});

const showPasswordRequirements = computed(() => (
  passwordRequirementsRequested.value && passwordStrength.value < 4
));

const passwordStrengthLabel = computed(() => {
  if (showPasswordRequirements.value) return 'Use 8+ characters with upper, lower and a number';
  if (passwordStrength.value < 2) return 'Password is too weak';
  if (passwordStrength.value < 4) return 'Almost there';
  return 'Strong password';
});

const handleSignUpValidationError = (event: { errors?: Array<{ name?: string }> }) => {
  if (event.errors?.some(issue => issue.name === 'password')) {
    passwordRequirementsRequested.value = true;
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
  loading.value = true;
  loadingProvider.value = null;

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
  passwordRequirementsRequested.value = false;
  loading.value = true;
  loadingProvider.value = null;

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
      } catch {
        console.warn('[login] pending_verification_storage_failed')
      }
      await navigateTo({ path: '/confirm', query: confirmationQuery })
      return
    }

    // Auto-confirmed (rare). Route straight to the app.
    if (signUpData?.user?.email_confirmed_at) {
      await trackSignupCandidate(signUpData.user.id)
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

type OAuthProvider = 'google' | 'apple';
const providerLabel = (provider: OAuthProvider) => provider === 'apple' ? 'Apple' : 'Google';
// Google's account chooser only; Apple takes no prompt parameter.
const providerQueryParams = (provider: OAuthProvider) => provider === 'google' ? { prompt: 'select_account' } : undefined;

const handleNativeAppleSignIn = async () => {
  error.value = '';
  loading.value = true;
  loadingProvider.value = 'apple';
  try {
    const signupCandidate = activeTab.value === 1;
    const data = await appleSignIn.signInNative();
    if (signupCandidate) await trackSignupCandidate(data.user?.id);
    await navigateTo(authRedirectTarget.value, { replace: true });
  } catch (err) {
    if (!isAppleSignInCancel(err)) error.value = normalizeAuthError(err, 'Failed to sign in with Apple');
  } finally {
    loading.value = false;
  }
};

const handleOAuthSignIn = async (provider: OAuthProvider) => {
  if (provider === 'apple' && runtimePlatform.value === 'ios') {
    await handleNativeAppleSignIn();
    return;
  }
  // Clear all previous error and success states
  error.value = '';
  loading.value = true;
  loadingProvider.value = provider;
  if (provider === 'apple') markAppleOAuthStarted();

  try {
    if (isCapacitorNativeRuntime()) {
      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: NATIVE_AUTH_CALLBACK_URL,
          skipBrowserRedirect: true,
          queryParams: providerQueryParams(provider)
        }
      });

      if (oauthError) throw oauthError;
      if (!data?.url) {
        throw new Error(`Unable to start ${providerLabel(provider)} sign-in. Please try again.`);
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
    if (activeTab.value === 1) callbackUrl.searchParams.set('source', 'signup');
    if (authRedirectTarget.value !== '/app') {
      callbackUrl.searchParams.set('redirect', authRedirectTarget.value);
    }
    const redirectTo = callbackUrl.toString();
    const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: providerQueryParams(provider)
      }
    });

    if (oauthError) throw oauthError;

    if (!data?.url) {
      throw new Error(`Unable to start ${providerLabel(provider)} sign-in. Please try again.`);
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
      throw new Error(`Please allow pop-ups to continue with ${providerLabel(provider)} sign-in.`);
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
    error.value = normalizeAuthError(err, `Failed to sign in with ${providerLabel(provider)}`);
    clearNativeAuthPending();
    if (oauthPopupMonitor) {
      clearInterval(oauthPopupMonitor);
      oauthPopupMonitor = null;
    }
    loading.value = false;
  }
};

const tabs = [
  { label: 'Log in', value: 0 },
  { label: 'Sign up', value: 1 }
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
    defaultValue: authDraftEmail.value || undefined,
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
    placeholder: 'Create a password',
  },
  {
    name: 'confirmPassword',
    type: 'password' as const,
    label: 'Confirm Password',
    placeholder: 'Confirm your password',
  },
];

// Apple's allowed button titles include "Sign up with Apple" and "Continue with Apple"; Google matches.
const providerButton = (provider: OAuthProvider) => ({
  label: `${activeTab.value === 1 ? 'Sign up' : 'Continue'} with ${providerLabel(provider)}`,
  icon: provider === 'apple' ? 'i-simple-icons-apple' : 'i-simple-icons-google',
  color: 'primary' as const,
  variant: 'solid' as const,
  size: 'lg' as const,
  // Apple's guidelines require its logo to match the button title colour.
  class: provider === 'apple' ? `${authPrimaryButtonClass} py-3` : authProviderPrimaryButtonClass,
  loading: loading.value && loadingProvider.value === provider,
  loadingIcon: 'i-lucide-circle-dashed',
  onClick: () => handleOAuthSignIn(provider),
});

// App Store guideline 4.8: iOS offers Google only alongside Sign in with Apple, which comes first there.
const providers = computed(() => {
  if (!appleSignIn.enabled.value) return runtimePlatform.value === 'ios' ? [] : [providerButton('google')];
  return runtimePlatform.value === 'ios'
    ? [providerButton('apple'), providerButton('google')]
    : [providerButton('google'), providerButton('apple')];
});

watch(activeTab, () => {
  error.value = '';
  currentEmail.value = '';
  signUpPassword.value = '';
  passwordRequirementsRequested.value = false;
});
</script>

<template>
  <AuthSplash v-if="shouldHoldLoginScreen" loading />

  <AuthShell
    v-else
    :title="activeTab === 0 ? 'Welcome back' : 'Create your account'"
  >
    <AuthCard body-class="space-y-4">
      <UTabs
        v-model="activeTab"
        :items="tabs"
        :content="false"
        color="neutral"
        variant="pill"
        class="auth-login-tabs w-full"
        :ui="{
          root: 'flex w-full flex-col',
          list: 'relative flex w-full gap-0 !rounded-[10px] bg-[var(--auth-surface-muted)] p-[3px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--auth-border)_68%,transparent)]',
          indicator: 'hidden',
          trigger: 'min-h-10 flex-1 !rounded-[10px] border border-transparent px-3 py-2 text-[13px] font-semibold text-[var(--auth-text-muted)] bg-transparent data-[state=active]:border-[var(--auth-primary)] data-[state=active]:bg-[var(--auth-primary-soft)] data-[state=active]:text-[var(--auth-primary)] data-[state=active]:shadow-none sm:text-sm'
        }"
      />

      <UAlert
        v-if="serviceUnavailable"
        color="warning"
        variant="subtle"
        title="Authentication is temporarily unavailable"
        :description="authServiceUnavailableMessage"
      />
      <UAlert
        v-if="accountDeletionConfirmed"
        color="success"
        variant="subtle"
        icon="i-lucide-circle-check"
        title="Account deletion started"
        :description="accountDeletionDescription"
      />
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="error"
        :class="authErrorAlertClass"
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
        <div v-if="activeTab === 0" key="signin" class="space-y-2">
          <UAuthForm
            ref="signInForm"
            :fields="signInFields"
            :providers="providers"
            :separator="providers.length ? authFormSeparator : undefined"
            :schema="signInSchema"
            :validate-on="authFormValidateOn"
            @submit="handleSignIn"
            @input="handleFormInput($event, 'signin')"
            @update:model-value="handleEmailUpdate"
          >
            <template #submit>
              <UButton
                type="submit"
                block
                color="primary"
                variant="solid"
                size="xl"
                :loading="loading && !oauthLoading"
                :class="authPrimaryButtonClass"
                loading-icon="i-lucide-circle-dashed"
              >
                Sign in
              </UButton>
            </template>
          </UAuthForm>

          <div class="flex justify-end" @pointerdown.capture="rememberCurrentSignInEmail">
            <UButton
              variant="link"
              color="primary"
              size="sm"
              :disabled="loading"
              class="min-h-11 px-1"
              to="/forgot-password"
            >
              Forgot password?
            </UButton>
          </div>
        </div>

        <div v-else key="signup" class="space-y-3">
          <UAuthForm
            :fields="signUpFields"
            :providers="providers"
            :separator="providers.length ? authFormSeparator : undefined"
            :schema="signUpSchema"
            :validate-on="authFormValidateOn"
            @submit="handleSignUp"
            @error="handleSignUpValidationError"
            @input="handleFormInput($event, 'signup')"
            @update:model-value="handleSignUpUpdate"
          >
            <template #submit>
              <div class="space-y-3" aria-live="polite">
                <div v-if="signUpPassword || showPasswordRequirements">
                  <div class="-mt-1.5 grid grid-cols-4 gap-1" aria-hidden="true">
                    <span v-for="index in 4" :key="index" class="h-[3px] rounded-full bg-slate-200 transition-colors duration-150 data-[active=true]:bg-[var(--auth-primary)]" :data-active="passwordStrength >= index" />
                  </div>
                  <p class="mt-1.5 text-xs text-[var(--auth-text-faint)]">{{ passwordStrengthLabel }}</p>
                </div>
                <UButton
                  type="submit"
                  block
                  color="primary"
                  variant="solid"
                  size="xl"
                  :loading="loading && !oauthLoading"
                  :class="authPrimaryButtonClass"
                  loading-icon="i-lucide-circle-dashed"
                >
                  Create account
                </UButton>
              </div>
            </template>
          </UAuthForm>

          <p class="px-1 text-center text-xs leading-relaxed text-[color:var(--auth-text-faint)]">
            By creating an account, you agree to the
            <NuxtLink v-bind="legalLink('/terms')" class="font-semibold text-[color:var(--auth-primary)]">Terms of Service</NuxtLink>
            and acknowledge the
            <NuxtLink v-bind="legalLink('/privacy')" class="font-semibold text-[color:var(--auth-primary)]">Privacy Policy</NuxtLink>.
          </p>
        </div>
      </Transition>
    </AuthCard>

    <Transition
      enter-active-class="transition-opacity duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="nativeOAuthCompleting" class="fixed inset-0 z-50 flex items-center justify-center bg-[color:var(--auth-canvas)]/95">
        <div class="flex flex-col items-center gap-3 text-center">
          <UIcon name="i-lucide-loader-circle" class="h-7 w-7 animate-spin text-[color:var(--auth-primary)]" />
          <div class="text-sm font-semibold">Signing you in</div>
        </div>
      </div>
    </Transition>
  </AuthShell>
</template>
