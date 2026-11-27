<script setup lang="ts">
import { z } from 'zod';
import { signupLandingTarget } from '~/utils/firstRunLifeSetup';
import { authErrorAlertClass, authErrorToneClass, authLinkButtonClass, authPrimaryButtonClass, authSuccessToneClass } from '~/utils/authUi';

definePageMeta({
  layout: false,
  colorMode: 'dark',
  viewTransition: true
});

const supabase = useSupabaseClient();
const appleSignIn = useAppleSignIn();
const user = useSupabaseUser();
const analyticsConsent = useAnalyticsConsent();
const { ready: authBootstrapReady } = useAuthBootstrap();
const route = useRoute();
const authRedirectTarget = computed(() => sanitizeAuthRedirect(route.query.redirect));
const goToLogin = () => {
  void navigateTo({
    path: '/login',
    query: authRedirectTarget.value === '/app'
      ? undefined
      : { redirect: authRedirectTarget.value }
  });
};
const goToSignUp = () => {
  void navigateTo({
    path: '/login',
    query: {
      tab: 'signup',
      ...(authRedirectTarget.value === '/app'
        ? {}
        : { redirect: authRedirectTarget.value }),
      // Correcting the signup keeps the trial button's attribution.
      ...(signupAf ? { af: signupAf } : {})
    }
  });
};
const OAUTH_POPUP_SIGNAL_KEY = 'tracker.auth.oauth.result';

const isInvalidSessionError = (value: unknown) => {
  const message = String((value as any)?.message ?? value ?? '');
  const stack = String((value as any)?.stack ?? '');
  const haystack = `${message}\n${stack}`;
  return /Unexpected token\s*</i.test(haystack) || /not valid JSON/i.test(haystack);
};

const isTransientSessionError = (value: unknown) => {
  const message = String((value as any)?.message ?? value ?? '');
  const name = String((value as any)?.name ?? '');
  return /abort|AbortError/i.test(name)
    || /fetch failed|network|timed out|etimedout|econn|failed to fetch|signal.*aborted|aborted/i.test(message);
};

const safeGetSession = async () => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session ?? null;
  } catch (error) {
    if (isInvalidSessionError(error) || isTransientSessionError(error)) {
      return null;
    }
    throw error;
  }
};

const waitForSession = async (timeoutMs = 5000) => {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const session = await safeGetSession();
    if (session) return session;
    await new Promise(resolve => setTimeout(resolve, 150));
  }

  return await safeGetSession();
};

const getCallbackCode = () => {
  const rawCode = route.query.code;
  return Array.isArray(rawCode) ? rawCode[0] : rawCode;
};

const isCodeExchangeRaceError = (value: unknown) => {
  const message = String((value as any)?.message ?? value ?? '');
  return /already.*used|invalid.*code|code.*expired|flow state|code verifier/i.test(message);
};

const resolveCodeCallbackSession = async () => {
  const autoDetectedSession = await waitForSession(1200);
  if (autoDetectedSession) {
    return autoDetectedSession;
  }

  const code = getCallbackCode();
  if (!code) {
    return null;
  }

  try {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data.session ?? await waitForSession(1000);
  } catch (error) {
    const recoveredSession = await waitForSession(1000);
    if (recoveredSession) {
      return recoveredSession;
    }

    if (isCodeExchangeRaceError(error) || isTransientSessionError(error)) {
      return null;
    }

    throw error;
  }
};

// Use unified auth flow composable
const { authError, checkUrlErrors, normalizeAuthError, setError, clearError, toastSuccess, toastError, toastInfo } = useAuthFlow();

// Check if this is a password recovery link - redirect immediately to update-password
if (route.query.type === 'recovery' || route.hash.includes('type=recovery')) {
  navigateTo({
    path: '/update-password',
    query: route.query,
    hash: route.hash,
  });
}

// Determine verification mode
const isFromSignup = computed(() => route.query.source === 'signup');
const isFromLink = computed(() => !!(route.query.token_hash || route.query.code));
const isRecoveryFlow = computed(() =>
  route.query.type === 'recovery' || route.hash.includes('type=recovery')
);
const isOAuthFlow = computed(() => !!route.query.code && !isRecoveryFlow.value);
// The signup screen waiting for the 6-digit code; the email link (source=signup too) confirms by itself instead.
const isCodeEntry = computed(() => isFromSignup.value && !isFromLink.value);
// Detect popup context: explicit flag from OAuth redirect or having a window.opener
const isPopup = ref(route.query.popup === '1')
const recoveryRedirectTarget = computed(() =>
  (route.query.redirectTo as string) || '/update-password'
);

// A public trial button's attribution (usePublicFunnel), read before any redirect drops the query.
const signupAf = signupAttributionFromQuery(route.query.af);

const trackSignupCompleted = async (userId: string | null | undefined) => {
  // The server counts new accounts once. An OAuth popup leaves it to its opener (login.vue): the popup closes at
  // once, which cancels its own request (a "Failed to fetch", shown by the dev error overlay; T0061).
  if (userId && !isPopup.value) void reportPublicSignup(signupAf);
  if (!userId || analyticsConsent.ownerId.value !== userId) return;
  await analyticsConsent.adoptAnonymousChoiceForSignup();
};

// The code check and the SIGNED_IN listener both observe one verification (verifyOtp and
// setSession each emit SIGNED_IN), so completion runs once: one toast, one redirect.
let signupVerificationCompleted = false;
const completeSignupVerification = (userId: string | null | undefined) => {
  if (signupVerificationCompleted) return;
  signupVerificationCompleted = true;
  isVerified.value = true;
  void trackSignupCompleted(userId);
  // Web: the toast outlives the route change, so the app opens at once (none in the mobile shell).
  toastSuccess('Email verified', 'Taking you to All My Days…');
  void navigateTo(signupLandingTarget(authRedirectTarget.value), { replace: true });
};

// State management
const isProcessing = ref(isFromLink.value);
const isVerified = ref(false);
const email = ref('');
const otpDigits = ref<number[]>([]);
const otpCode = computed(() => otpDigits.value.join(''));
const loading = ref(false);
const resendLoading = ref(false);
const resendSeconds = ref(60);
const resendMessage = ref('');
let resendTimer: ReturnType<typeof setInterval> | null = null;
let lastSubmittedOtp = '';

// Display error - use authError from composable
const displayError = computed(() => authError.value?.message || '');
const verificationPending = computed(() => isProcessing.value || (!isVerified.value && !displayError.value));

// OTP validation schema
const otpSchema = z.string().regex(/^\d{6}$/, 'OTP must be 6 digits');

// Verify OTP code
const verifyOtp = async () => {
  if (loading.value || isVerified.value) return;
  const validation = otpSchema.safeParse(otpCode.value);
  if (!validation.success) {
    setError(validation.error.issues[0]?.message || 'Invalid OTP format', 'form');
    return;
  }

  loading.value = true;
  clearError();

  try {
    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      email: email.value,
      token: otpCode.value,
      type: 'email'
    });

    if (verifyError) throw verifyError;

    if (data.session) {
      const verifiedUserId = (data.session.user as { id?: string } | undefined)?.id;
      // Ensure session is persisted in this window (only if we have refresh token)
      try {
        if (data.session.refresh_token) {
          await supabase.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token
          });
        }
      } catch { /* ignore */ }

      if (isRecoveryFlow.value) {
        void trackSignupCompleted(verifiedUserId);
        isVerified.value = true;
        toastInfo('Reset link confirmed', 'Please set a new password to finish signing in.');
        navigateTo(recoveryRedirectTarget.value);
      } else {
        completeSignupVerification(verifiedUserId);
      }
    }
  } catch (err: any) {
    lastSubmittedOtp = '';
    setError(normalizeAuthError(err, 'Failed to verify OTP'), 'form');
  } finally {
    loading.value = false;
  }
};

const stopResendTimer = () => {
  if (resendTimer) {
    clearInterval(resendTimer);
    resendTimer = null;
  }
};

const startResendTimer = () => {
  stopResendTimer();
  resendSeconds.value = 60;
  resendTimer = setInterval(() => {
    resendSeconds.value = Math.max(0, resendSeconds.value - 1);
    if (resendSeconds.value === 0) stopResendTimer();
  }, 1000);
};

const appApi = useAppApi();

const resendVerification = async () => {
  if (!email.value || resendLoading.value || resendSeconds.value > 0) return;
  resendLoading.value = true;
  resendMessage.value = '';
  clearError();
  try {
    await appApi.fetchApi('/api/auth/resend-verification', {
      method: 'POST',
      body: { email: email.value, ...(signupAf ? { af: signupAf } : {}) }
    });
    resendMessage.value = 'Sent. Check your inbox.';
    startResendTimer();
  } catch (value) {
    setError(normalizeAuthError(value, 'Could not resend the code. Please try again.'), 'form');
  } finally {
    resendLoading.value = false;
  }
};

watch(otpDigits, (digits) => {
  const code = digits.join('');
  if (authError.value?.type === 'form') clearError();
  if (code.length === 6 && /^\d{6}$/.test(code) && code !== lastSubmittedOtp) {
    lastSubmittedOtp = code;
    void verifyOtp();
  }
}, { deep: true });

const publishPopupAuthResult = (status: 'success' | 'error', message?: string) => {
  const payload = { type: 'supabase:auth:oauth', status, message, sentAt: Date.now() };

  try {
    if (typeof window !== 'undefined' && window.opener && !window.opener.closed) {
      window.opener.postMessage(payload, window.location.origin);
    }
  } catch { /* ignore */ }

  try {
    localStorage.setItem(OAUTH_POPUP_SIGNAL_KEY, JSON.stringify(payload));
  } catch { /* ignore */ }
};

const attemptPopupClose = () => {
  try {
    window.close();
  } catch { /* ignore */ }

  try {
    window.open('', '_self');
    window.close();
  } catch { /* ignore */ }
};

// Helper to notify parent window (if this page opened in a popup) and close it
const notifyPopupAndClose = async (status: 'success' | 'error', message?: string) => {
  if (!isPopup.value) {
    return false;
  }

  publishPopupAuthResult(status, message);
  await new Promise((resolve) => setTimeout(resolve, 150));
  attemptPopupClose();
  return true;
};

// Handle link-based verification
const handleLinkVerification = async () => {
  isProcessing.value = true;

  try {
    // Handle token_hash verification (email verification links)
    if (route.query.token_hash) {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: route.query.token_hash as string,
        type: route.query.type as any
      });

      if (verifyError) throw verifyError;

      if (data.session) {
        const verifiedUserId = (data.session.user as { id?: string } | undefined)?.id;
        // Ensure session is persisted in this window
        try {
          if (data.session.refresh_token) {
            await supabase.auth.setSession({
              access_token: data.session.access_token,
            refresh_token: data.session.refresh_token
          });
        }
      } catch { /* ignore */ }
      isProcessing.value = false;

        if (isPopup.value) {
          void trackSignupCompleted(verifiedUserId);
          isVerified.value = true;
          // In popup, do not navigate anywhere—just notify and close quickly
          await notifyPopupAndClose('success')
          return
        } else if (isRecoveryFlow.value) {
          isVerified.value = true;
          toastInfo('Reset link confirmed', 'Please set a new password to finish signing in.');
          navigateTo(recoveryRedirectTarget.value);
        } else if (isFromSignup.value) {
          // Signup verification via token_hash
          completeSignupVerification(verifiedUserId);
        } else {
          void trackSignupCompleted(verifiedUserId);
          isVerified.value = true;
          toastSuccess('Email verified', 'Your email has been successfully verified');
          if (!(await notifyPopupAndClose('success'))) navigateTo(authRedirectTarget.value);
        }
      }
    }
    // Handle PKCE code exchange
    else if (route.query.code) {
      const session = await resolveCodeCallbackSession();

      // Check final session status
      if (session) {
        // Before the popup closes: keeps Apple's token so account deletion can revoke it.
        await appleSignIn.captureOAuthCredential(session);
        const verifiedUserId = (session.user as { id?: string } | undefined)?.id;
        isProcessing.value = false;

        if (isFromSignup.value && !isPopup.value && !isRecoveryFlow.value) {
          // The signup email link (PKCE code): same completion as the 6-digit code.
          completeSignupVerification(verifiedUserId);
          return;
        }
        void trackSignupCompleted(verifiedUserId);
        isVerified.value = true;

        if (isPopup.value) {
          await notifyPopupAndClose('success')
          return
        } else if (isRecoveryFlow.value) {
          toastInfo('Reset link confirmed', 'Please set a new password to finish signing in.');
          navigateTo(recoveryRedirectTarget.value);
        } else {
          // For OAuth PKCE success: avoid "Email verified" toast
          if (!isOAuthFlow.value) {
            toastSuccess('Email verified', 'Your email has been successfully verified');
            await new Promise(resolve => setTimeout(resolve, 1500));
          }
          if (!(await notifyPopupAndClose('success'))) {
            navigateTo(authRedirectTarget.value);
          }
        }
      } else {
        throw new Error('Sign-in did not finish. Please try again.');
      }
    }
  } catch (err: any) {
    const message = normalizeAuthError(err, 'Invalid or expired verification link');
    setError(message, 'link');
    isProcessing.value = false;
    await notifyPopupAndClose('error', message);
  }
};

// Handle auth state changes
watch(user, async (newUser) => {
  if (!authBootstrapReady.value) {
    return;
  }

  if (newUser && !authError.value && !isFromSignup.value) {
    // If this window is an OAuth popup, do not navigate—close instead
    if (isPopup.value) {
      await notifyPopupAndClose('success')
      return
    }

    if (isRecoveryFlow.value) {
      navigateTo(recoveryRedirectTarget.value);
      return;
    }
    // User authenticated via link - redirect in full window context
    navigateTo(authRedirectTarget.value);
  }
}, { immediate: true });

// Initialize on mount
onMounted(async () => {
  // Determine popup context at runtime
  try {
    isPopup.value = !!(window.opener && !window.opener.closed) || route.query.popup === '1'
  } catch {
    isPopup.value = route.query.popup === '1'
  }
  // Check for URL errors first
  checkUrlErrors('verification');

  if (authError.value?.message) {
    isProcessing.value = false;
    await notifyPopupAndClose('error', authError.value.message);
    return;
  }

  // Get email from sessionStorage (set during signup)
  const storedEmail = sessionStorage.getItem('pendingVerificationEmail');
  if (storedEmail) {
    email.value = storedEmail;
  }

  // Fetch the landing page while the code is typed or the link exchanged, so verifying opens it at once.
  if (isFromSignup.value && !isPopup.value) {
    void preloadRouteComponents(signupLandingTarget(authRedirectTarget.value)).catch(() => undefined);
  }

  // Listen for auth state changes - if user verifies email on another device and signs in
  // this page should automatically redirect to home. Registered before any await so its cleanup binds.
  if (isCodeEntry.value) {
    startResendTimer();
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      // User signed in (verified email on another device and logged in)
      if (event === 'SIGNED_IN' && session) {
        completeSignupVerification((session.user as { id?: string } | undefined)?.id);
      }
    });

    onUnmounted(() => {
      authListener.subscription.unsubscribe();
    });
  }

  // If coming from link, handle verification
  if (isFromLink.value) {
    await handleLinkVerification();
  }

  // If no email is available and from signup, redirect back to login. A verification link opens in a new
  // tab without the stored email; it has already signed in (or shown its own error), so it never goes back.
  if (isCodeEntry.value && !email.value) {
    toastError('Session expired', 'Please sign up again');
    navigateTo({
      path: '/login',
      query: {
        tab: 'signup',
        ...(authRedirectTarget.value !== '/app'
          ? { redirect: authRedirectTarget.value }
          : {}),
        ...(signupAf ? { af: signupAf } : {})
      }
    });
  }
});

// Cleanup
onUnmounted(() => {
  stopResendTimer();
  sessionStorage.removeItem('pendingVerificationEmail');
});
</script>

<template>
  <AuthShell
    :title="isCodeEntry ? '' : (displayError ? 'Verification failed' : isVerified ? 'You’re verified' : isFromSignup ? 'Confirming your sign-up' : 'Verifying your email')"
  >
    <AuthCard
      v-if="isCodeEntry"
      title="Verify your email"
      :description="email ? `We emailed ${email}` : ''"
      back-label="Back to sign up"
      @back="goToSignUp"
    >
      <Transition
        mode="out-in"
        enter-active-class="transition-all duration-200 ease-out"
        enter-from-class="opacity-0 scale-95"
        enter-to-class="opacity-100 scale-100"
      >
        <div v-if="isVerified" key="verified" class="py-8 text-center" role="status">
          <div class="mx-auto grid size-16 place-items-center rounded-full" :class="authSuccessToneClass">
            <UIcon name="i-lucide-check" class="size-8" />
          </div>
          <p class="mt-4 font-display text-xl font-bold">Email verified</p>
          <p class="mt-1 text-sm text-[color:var(--auth-text-muted)]">Opening All My Days…</p>
        </div>

        <div v-else key="code" class="space-y-5">
          <UAlert
            v-if="displayError"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :title="displayError"
            :class="authErrorAlertClass"
          />

          <div class="flex justify-center">
            <UPinInput
              v-model="otpDigits"
              type="number"
              otp
              autofocus
              :length="6"
              size="xl"
              :disabled="loading"
              class="w-full justify-center"
              :ui="{ base: 'size-11 rounded-(--radius-auth-control) text-lg font-bold sm:size-12' }"
              aria-label="Six-digit verification code"
            />
          </div>

          <UButton
            block
            color="primary"
            variant="solid"
            size="xl"
            :loading="loading"
            :disabled="otpCode.length !== 6"
            :class="authPrimaryButtonClass"
            @click="verifyOtp"
          >
            Verify email
          </UButton>

          <div class="text-center text-sm text-[color:var(--auth-text-muted)]" aria-live="polite">
            <p v-if="resendMessage" class="mb-1 font-semibold text-[var(--auth-success)]">{{ resendMessage }}</p>
            <span v-if="resendSeconds > 0">Resend available in 0:{{ String(resendSeconds).padStart(2, '0') }}</span>
            <UButton
              v-else
              color="neutral"
              variant="link"
              :class="['min-h-11', authLinkButtonClass]"
              :loading="resendLoading"
              @click="resendVerification"
            >
              Resend code
            </UButton>
          </div>

          <p class="text-center text-xs leading-relaxed text-[color:var(--auth-text-faint)]">
            You can also verify by opening the link in the same email.
          </p>

          <p class="text-center text-sm text-[color:var(--auth-text-muted)]">
            Already have an account?
            <UButton color="neutral" variant="link" :class="['min-h-11 px-1', authLinkButtonClass]" @click="goToLogin">
              Sign in
            </UButton>
          </p>
        </div>
      </Transition>
    </AuthCard>

    <AuthCard v-else-if="isFromLink">
      <div class="flex flex-col items-center py-7 text-center">
        <UIcon v-if="verificationPending" name="i-lucide-loader-circle" class="size-8 animate-spin text-[var(--auth-primary)]" />
        <div v-else-if="isVerified" class="grid size-14 place-items-center rounded-full" :class="authSuccessToneClass">
          <UIcon name="i-lucide-check" class="size-7" />
        </div>
        <div v-else-if="displayError" class="grid size-14 place-items-center rounded-full" :class="authErrorToneClass">
          <UIcon name="i-lucide-x" class="size-7" />
        </div>

        <p class="mt-4 text-sm leading-relaxed text-[color:var(--auth-text-muted)]">
          {{ verificationPending ? (isFromSignup ? 'Signing you in…' : 'Please wait while we securely confirm your link.') : isVerified ? 'Your email is confirmed. Opening All My Days…' : displayError }}
        </p>
        <UButton v-if="displayError" block color="primary" variant="solid" size="xl" class="mt-5" :class="authPrimaryButtonClass" @click="goToLogin">
          Return to sign in
        </UButton>
      </div>
    </AuthCard>

    <AuthCard v-else>
      <div class="space-y-4 text-center">
        <p class="text-sm leading-relaxed text-[color:var(--auth-text-muted)]">
          Start from sign up, or open the verification link from your email.
        </p>
        <UButton block color="primary" variant="solid" size="xl" :class="authPrimaryButtonClass" @click="goToLogin">
          Go to sign in
        </UButton>
      </div>
    </AuthCard>
  </AuthShell>
</template>
