<script setup lang="ts">
import { z } from 'zod';

definePageMeta({
  layout: false
});

const supabase = useSupabaseClient();
const user = useSupabaseUser();
const { capture: captureAnalytics, identifyUser } = useAnalytics();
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
const trackedSignupCompletionKeys = new Set<string>();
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
// Detect popup context: explicit flag from OAuth redirect or having a window.opener
const isPopup = ref(false)
const recoveryRedirectTarget = computed(() =>
  (route.query.redirectTo as string) || '/update-password'
);

const trackSignupCompleted = (userId: string | null | undefined) => {
  if (!isFromSignup.value || !userId) {
    return;
  }

  const storageKey = `analytics:signup-completed:${userId}`;
  if (trackedSignupCompletionKeys.has(userId) || sessionStorage.getItem(storageKey) === '1') {
    return;
  }

  trackedSignupCompletionKeys.add(userId);
  sessionStorage.setItem(storageKey, '1');
  identifyUser(userId);
  captureAnalytics('signup_completed', { source: 'confirm' });
};

// State management
const isProcessing = ref(false);
const isVerified = ref(false);
const email = ref('');
const otpCode = ref('');
const loading = ref(false);

// Display error - use authError from composable
const displayError = computed(() => authError.value?.message || '');

// OTP validation schema
const otpSchema = z.string().regex(/^\d{6}$/, 'OTP must be 6 digits');

// Verify OTP code
const verifyOtp = async () => {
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
      trackSignupCompleted(verifiedUserId);
      isVerified.value = true;

      if (isRecoveryFlow.value) {
        toastInfo('Reset link confirmed', 'Please set a new password to finish signing in.');
        navigateTo(recoveryRedirectTarget.value);
      } else {
        toastSuccess('Email verified', 'Your email has been successfully verified');

        // Redirect after short delay
        setTimeout(() => {
          navigateTo(authRedirectTarget.value);
        }, 1500);
      }
    }
  } catch (err: any) {
    setError(normalizeAuthError(err, 'Failed to verify OTP'), 'form');
  } finally {
    loading.value = false;
  }
};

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
      trackSignupCompleted(verifiedUserId);
      isVerified.value = true;
      isProcessing.value = false;

        if (isPopup.value) {
          // In popup, do not navigate anywhere—just notify and close quickly
          await notifyPopupAndClose('success')
          return
        } else if (isRecoveryFlow.value) {
          toastInfo('Reset link confirmed', 'Please set a new password to finish signing in.');
          navigateTo(recoveryRedirectTarget.value);
        } else {
          // Email verification via token_hash
          toastSuccess('Email verified', 'Your email has been successfully verified');
          await new Promise(resolve => setTimeout(resolve, 1500));
          if (!(await notifyPopupAndClose('success'))) {
            navigateTo(authRedirectTarget.value);
          }
        }
      }
    }
    // Handle PKCE code exchange
    else if (route.query.code) {
      const session = await resolveCodeCallbackSession();

      // Check final session status
      if (session) {
        const verifiedUserId = (session.user as { id?: string } | undefined)?.id;
        trackSignupCompleted(verifiedUserId);
        isVerified.value = true;
        isProcessing.value = false;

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
    await notifyPopupAndClose('error', authError.value.message);
  }

  // Get email from sessionStorage (set during signup)
  const storedEmail = sessionStorage.getItem('pendingVerificationEmail');
  if (storedEmail) {
    email.value = storedEmail;
  }

  // If coming from link, handle verification
  if (isFromLink.value) {
    await handleLinkVerification();
  }

  // If no email is available and from signup, redirect back to login
  if (isFromSignup.value && !email.value) {
    toastError('Session expired', 'Please sign up again');
    navigateTo({
      path: '/login',
      query: {
        tab: 'signup',
        ...(authRedirectTarget.value !== '/app'
          ? { redirect: authRedirectTarget.value }
          : {})
      }
    });
  }

  // Listen for auth state changes - if user verifies email on another device and signs in
  // this page should automatically redirect to home
  if (isFromSignup.value) {
    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      // User signed in (verified email on another device and logged in)
      if (event === 'SIGNED_IN' && session) {
        trackSignupCompleted((session.user as { id?: string } | undefined)?.id);
        toastSuccess('Email verified', 'Redirecting to your dashboard...');

        // Short delay then redirect
        await new Promise(resolve => setTimeout(resolve, 1500));
        navigateTo(authRedirectTarget.value);
      }
    });

    onUnmounted(() => {
      authListener.subscription.unsubscribe();
    });
  }
});

// Cleanup
onUnmounted(() => {
  sessionStorage.removeItem('pendingVerificationEmail');
});
</script>

<template>
  <div class="min-h-screen bg-default text-default flex items-center justify-center p-4">
    <div class="w-full max-w-4xl">
      <!-- Link verification variant (simple spinner + status) -->
      <UCard v-if="isFromLink" class="w-full max-w-sm mx-auto">
        <template #header>
          <div class="flex items-center gap-3">
            <div v-if="isProcessing" class="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full" />
            <UIcon
              v-else-if="displayError"
              name="i-lucide-x-circle"
              class="h-5 w-5 text-error"
            />
            <UIcon
              v-else-if="isVerified"
              name="i-lucide-check-circle"
              class="h-5 w-5 text-success"
            />
            <h1 class="text-xl font-semibold">
              {{
                displayError ? 'Verification Failed' :
                isVerified ? 'Verified!' :
                'Verifying...'
              }}
            </h1>
          </div>
        </template>

        <UAlert
          v-if="displayError"
          color="error"
          variant="subtle"
          :title="displayError"
          class="mb-4"
        />

        <p v-if="isProcessing" class="text-sm text-muted">
          Verifying your email. Please wait...
        </p>

        <p v-if="isVerified" class="text-sm text-muted">
          Email verified successfully! Redirecting in 3 seconds...
        </p>

        <!-- Action options for errors -->
        <div v-if="displayError" class="mt-4 space-y-3">
          <p class="text-sm text-muted">
            Please return to the login page to try again.
          </p>

          <!-- Show sign in button -->
            <UButton
              block
              color="primary"
              @click="goToLogin"
            >
              Go to Sign In
            </UButton>
        </div>
      </UCard>

      <!-- Signup verification variant (dual verification: link + OTP) -->
      <UCard v-else-if="isFromSignup" class="w-full">
        <template #header>
          <div class="flex items-center gap-3">
            <UIcon name="i-lucide-mail-check" class="h-6 w-6 text-primary flex-shrink-0" />
            <div class="flex flex-col gap-1">
              <h1 class="text-2xl font-bold">Verify Your Email</h1>
              <p class="text-sm text-muted">
                We've sent a verification email to <span class="font-medium text-default">{{ email }}</span>
              </p>
            </div>
          </div>
        </template>

        <UAlert
          v-if="displayError"
          color="error"
          variant="subtle"
          :title="displayError"
          class="mb-6"
        />

        <!-- Dual verification options with OR divider -->
        <div class="relative grid md:grid-cols-[1fr_auto_1fr] gap-8 md:gap-12">
          <!-- Left: Click link instruction -->
          <div class="space-y-4">
            <div class="flex items-center gap-3 mb-4">
              <div class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <UIcon name="i-lucide-link" class="h-5 w-5" />
              </div>
              <h3 class="text-lg font-semibold">Click the Link</h3>
            </div>
            <p class="text-sm text-muted leading-relaxed">
              Open your email and click the verification link to instantly verify your account.
            </p>
            <div class="p-4 bg-muted/30 rounded-lg border border-[var(--ui-border)]">
              <div class="flex gap-3">
                <div class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <UIcon name="i-lucide-lightbulb" class="h-4 w-4" />
                </div>
                <p class="text-xs text-muted leading-relaxed">
                  Check your spam or promotions folder if you don't see the email in your inbox
                </p>
              </div>
            </div>
          </div>

          <!-- Center: OR divider -->
          <div class="hidden md:flex flex-col items-center justify-between py-4">
            <div class="w-px flex-1 bg-[var(--ui-border)]"/>
            <span class="py-1 text-xs font-medium tracking-wide text-muted">OR</span>
            <div class="w-px flex-1 bg-[var(--ui-border)]"/>
          </div>

          <!-- Mobile OR divider -->
          <div class="md:hidden flex items-center gap-4 -my-2">
            <div class="flex-1 h-px bg-[var(--ui-border)]"/>
            <span class="text-xs font-semibold uppercase tracking-[0.3em] text-muted">or</span>
            <div class="flex-1 h-px bg-[var(--ui-border)]"/>
          </div>

          <!-- Right: OTP entry -->
          <div class="space-y-4">
            <div class="flex items-center gap-3 mb-4">
              <div class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <UIcon name="i-lucide-key-round" class="h-5 w-5" />
              </div>
              <h3 class="text-lg font-semibold">Enter the Code</h3>
            </div>
            <p class="text-sm text-muted leading-relaxed mb-4">
              Enter the 6-digit verification code from your email:
            </p>
            <UInput
              v-model="otpCode"
              type="text"
              inputmode="numeric"
              pattern="[0-9]*"
              placeholder="000000"
              maxlength="6"
              :disabled="loading || isVerified"
              size="xl"
              class="[&_input]:text-center [&_input]:text-2xl [&_input]:font-mono [&_input]:tracking-[0.5em] [&_input]:pl-4"
              @keyup.enter="verifyOtp"
            />
            <UButton
              :loading="loading"
              :disabled="otpCode.length !== 6 || loading || isVerified"
              size="lg"
              block
              @click="verifyOtp"
            >
              <UIcon name="i-lucide-check-circle" class="mr-2" />
              Verify Code
            </UButton>
          </div>
        </div>
      </UCard>

      <!-- Fallback for direct access without params -->
      <UCard v-else class="w-full max-w-sm mx-auto">
        <template #header>
          <h1 class="text-xl font-semibold">Email Verification</h1>
        </template>
        <p class="text-sm text-muted mb-4">
          This page is for email verification. Please sign up or check your email for a verification link.
        </p>
        <UButton block @click="goToLogin">
          Go to Login
        </UButton>
      </UCard>
    </div>
  </div>
</template>
